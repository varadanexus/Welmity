import type {PoolClient} from 'pg';
import {filters,type Contact,type Draft,type Source,type Summary} from '../admin/whatsapp-campaign';
import {normalizeDirectoryPhone} from '../admin/whatsapp-directory-matching';
import {contactInfo,verifiedNumber,fail} from './whatsapp-directory-access';

export const check=(ok:unknown,message='Invalid request.')=>{if(!ok)fail(400,message)};
export const keys=(obj:object,allowed:string[])=>check(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>allowed.includes(k)));
export const uuid=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
export function source(s:Source){keys(s,['id','revision']);check(uuid(s.id)&&Number.isSafeInteger(s.revision)&&s.revision>0)}
const limit=5000;
function ids(list:string[]){check(Array.isArray(list)&&list.length<=limit&&list.every(uuid)&&new Set(list).size===list.length,'Invalid, duplicate or oversized selection. Maximum 5,000 contacts.')}
type Member={id:string;manual:boolean;occurrences:number;excluded:boolean};
export async function snapshot(c:PoolClient,d:Draft,group:boolean){
 ids(d.manual);ids(d.excluded);check(typeof d.refresh==='boolean'&&Array.isArray(d.sources)&&d.sources.length<=50);
 d.sources.forEach(source);check(new Set(d.sources.map(s=>s.id)).size===d.sources.length);
 if(group)check(!d.sources.length&&!d.excluded.length&&!d.refresh);
 const counts=new Map<string,number>();
 if(!group&&d.id&&!d.refresh){
  const saved=(await c.query('select group_id,group_revision from welmity_admin.whatsapp_campaign_sources where campaign_id=$1',[d.id])).rows;
  if(saved.length!==d.sources.length||!saved.every(r=>d.sources.some(s=>s.id===r.group_id&&s.revision===r.group_revision)))fail(409,'Review a group refresh first.');
  const rows=await c.query('select recipient_id,occurrences-manual::int n from welmity_admin.whatsapp_campaign_recipients where campaign_id=$1',[d.id]);
  for(const r of rows.rows)if(r.n)counts.set(r.recipient_id,r.n);
 }else if(d.sources.length){
  const groups=d.sources.map(s=>s.id);
  const rows=(await c.query('select id,revision from welmity_admin.whatsapp_audience_groups where not archived and id=any($1::uuid[])',[groups])).rows;
  if(rows.length!==groups.length||!rows.every(r=>d.sources.some(s=>s.id===r.id&&s.revision===r.revision)))fail(409,'Group changed, archived or unavailable. Review the sources.');
  const members=await c.query('select recipient_id,count(*)::int n from welmity_admin.whatsapp_audience_group_members where group_id=any($1::uuid[]) group by recipient_id limit 5001',[groups]);
  for(const r of members.rows)counts.set(r.recipient_id,r.n);
 }
 const manual=new Set(d.manual),excluded=new Set(d.excluded);
 for(const id of manual)counts.set(id,(counts.get(id)??0)+1);
 check(counts.size<=limit,'Limit the combined selection to 5,000 contacts.');
 const members:Member[]=Array.from(counts,([id,occurrences])=>({id,occurrences,manual:manual.has(id),excluded:excluded.has(id)}));
 const existing=await c.query('select count(*)::int n from welmity_admin.whatsapp_live_recipients where id=any($1::uuid[])',[[...new Set([...counts.keys(),...excluded])]]);
 check(existing.rows[0].n===new Set([...counts.keys(),...excluded]).size,'Invalid recipient.');
 return members;
}

function reason(row:Record<string,unknown>,verified:boolean,category:string){
 if(row.archived||row.status==='archived')return 'Recipient unavailable';
 if(!verified)return 'Unverified recipient';
 if(row.consent_state==='withdrawn')return 'Consent withdrawn';
 if(row.consent_state==='declined')return 'Consent declined';
 if(row.consent_state!=='granted')return 'Consent missing';
 if(row.pending)return 'Suppressed: unresolved dispatch';
 return category==='MARKETING'?'Marketing consent verification required':'Potentially eligible';
}
export async function audience(c:PoolClient,members:Member[],category:string,f:typeof filters,page:number,all:boolean,mode:'page'|'directory'|'totals'='page'){
 keys(f,Object.keys(filters));
 for(const k of Object.keys(filters) as (keyof typeof filters)[])check(typeof f[k]==='string'&&f[k].length<=100);
 check(['','patient','partner','general'].includes(f.type)&&['','active','inactive'].includes(f.active)&&['','yes','no'].includes(f.verified)&&
  ['','granted','declined','withdrawn','not_recorded'].includes(f.consent)&&['','selected','excluded'].includes(f.scope)&&(!f.prefix||/^\+?[1-9]\d{0,2}$/.test(f.prefix)));
 const summary:Summary={selected:0,unique:0,duplicates:0,excluded:0,reasons:{},ids:[]};
 const selected=new Map(members.filter(m=>!m.excluded).map(m=>[m.id,m.occurrences])),seen=new Set<string>();
 const query=(normalizeDirectoryPhone(f.query)||f.query.trim()).toLowerCase(),items:Contact[]=[],matching:string[]=[];
 let count=0,last='00000000-0000-0000-0000-000000000000';
 const scan=`select r.id recipient_id,r.reference,r.phone_ciphertext,r.phone_digest,r.phone_suffix,r.key_fingerprint,r.archived,r.consent_state,r.category,
  r.details_ciphertext,r.directory_key,p.profile_ciphertext,p.key_fingerprint profile_key,t.status,
  exists(select 1 from welmity_admin.whatsapp_live_dispatch d where d.recipient_id=r.id and d.outcome in ('reserved','uncertain')) pending
  from welmity_admin.whatsapp_live_recipients r left join welmity_admin.whatsapp_live_customer_profiles p on p.recipient_id=r.id
  left join welmity_admin.whatsapp_live_conversations t on t.recipient_id=r.id where r.id>$1 and
  (r.id=any($2::uuid[]) or ($3 and ($4='' or r.category=$4) and ($5='' or r.consent_state=$5) and ($6='' or r.archived=($6='inactive')))) order by r.id limit 256`;
 const chosen=[...selected.keys()];
 do{
  const rows=(await c.query(scan,[last,chosen,!f.scope,f.type,f.consent,f.active])).rows;
  for(const row of rows){
   const id:string=row.recipient_id;last=id;
   let phone='';try{phone=verifiedNumber(row)}catch{/* do not disclose unverified numbers */}
   let why=reason(row,!!phone,category);
   const times=selected.get(id);
   if(times){
    summary.selected+=times;
    const identity=phone?row.phone_digest:id;
    if(seen.has(identity))why='Duplicate';else{seen.add(identity);summary.ids.push(id);if(why!=='Potentially eligible')summary.excluded++}
    summary.reasons[why]=(summary.reasons[why]??0)+1;
   }
   if(mode==='totals')continue;
   if((f.scope==='excluded'&&why==='Potentially eligible')||(f.verified&&!!phone!==(f.verified==='yes'))||
    (f.prefix&&!phone.startsWith('+'+f.prefix.replace('+','')))||(f.type&&row.category!==f.type)||(f.consent&&row.consent_state!==f.consent)||(f.active&&row.archived!==(f.active==='inactive')))continue;
   const display=!all&&count>=page*20&&items.length<20;
   let name=row.reference;
   if(phone&&(display||query||f.tag||f.country)){
    const profile=await contactInfo(c,row);name=profile.displayName||name;
    if(f.country&&profile.country.toLowerCase()!==f.country.trim().toLowerCase())continue;
    if(f.tag&&!profile.tags.toLowerCase().includes(f.tag.trim().toLowerCase()))continue;
    if(query&&![name,phone,row.reference,profile.organization,profile.email,profile.tags,profile.country].some(v=>v?.toLowerCase().includes(query)))continue;
   }else if(f.country||f.tag||(query&&!name.toLowerCase().includes(query)))continue;
   count++;if((all||mode==='directory'||f.scope)&&count<=limit)matching.push(id);
   if(display)items.push({id,name,category:row.category,consent:row.consent_state,suffix:phone?row.phone_suffix:'',reason:why});
  }
  if(rows.length<256)break;
 }while(true);
 summary.unique=seen.size;summary.duplicates=summary.selected-summary.unique;
 if(all)check(count<=limit,'Narrow filters to at most 5,000 contacts.');
 return {summary,count,items,matching:count<=limit?matching:[]};
}
import 'server-only';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {origin} from '../server/search-config.mjs';
import {publicEntities} from '../server/search-entities';
import {effectiveGrants} from './staff-access-db';
import {allowedPage} from './page-policy';
import {permitsCommunication} from './communication-access';
import {employeeProjection} from './employee-projection';
import {parseRegister,type Fields,type Saved} from './search-model';
import {dateOK,day,links,profiles,stages,type Actor,type Body,type Fail,type Log} from './intelligence';

export async function research(c:PoolClient,a:Actor,b:Body,fail:Fail,log:Log,rights:string[]){
 const section=String(b.page).slice(7),back=section==='backlinks',fields=back?links:profiles,op=String(b.op);
 const read='search-'+section+'.read',page='search/search-'+section;
 const eligible=(u:Actor)=>u.is_owner||allowedPage(u,page)&&u.permissions.includes(read);
 if(op==='history'&&typeof b.id==='string')return {versions:(await c.query('select id,version,changed,data from welmity_admin.search_versions where section=$1 and id=$2 order by version desc limit 30',[section,b.id])).rows};
 if(back&&op==='list'&&b.slice==='destinations')return {paths:(await publicEntities()).map(e=>origin+e.path)};
 const policy=a.is_owner||op==='export'?null:await employeeProjection(c,op!=='list');
 const name=policy?.restricted&&(policy.name??0)<2?"'Restricted employee'":'u.display_name';
 const staff=op==='export'?[]:(await c.query<Actor&{name:string}>(`select u.id,${name} as name,r.is_owner,${effectiveGrants} as permissions from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.active and not u.qa_account and not u.must_change_password ${policy?.restricted?'and welmity_admin.employee_visible(u.id)':''} order by name,u.id`)).rows.filter(eligible).map(({id,name})=>({id,name}));
 if(op==='list'||op==='export'){
  const offset=Number(b.offset??0);if(!Number.isSafeInteger(offset)||offset<0||offset>10000)return fail(400,'Invalid offset.');
  const where=`section=$1 and ($2='' or position(lower($2) in lower(data::text))>0) and ($3='' or data->>'status'=$3) and ($4='' or data->>'employee'=$4)`,due=`nullif(data->>'followUp','')<=$5 and data->>'status' not in ('Rejected','Archived','Done')`;
  const args=[section,String(b.filter??'').slice(0,120),String(b.status??''),String(b.employee??''),day()];
  const order=b.sort==='name'?"lower(data->>'name'),changed desc":b.sort==='status'?"data->>'status',changed desc":b.sort==='recent'?'changed desc':'urgent desc nulls last,changed desc';
  const {total,due:dueCount,records}=(await c.query<{total:number;due:number;records:Saved[]}>(`with matches as (
   select id,data,version,changed,(${due}) urgent from welmity_admin.search_records where ${where}
  ), page as (select *,row_number() over(order by ${order},id) seq from matches order by ${order},id limit 25 offset $6)
  select count(*)::int total,count(*) filter(where urgent)::int due,
   coalesce((select jsonb_agg(to_jsonb(p)-'urgent'-'seq' order by seq) from page p),'[]'::jsonb) records from matches`,[...args,offset])).rows[0];
  if(op==='export'){
   const quote=(s:string)=>'"'+(/^[\s]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
   await log('search_export',String(records.length));
   return {csv:[links.join(','),...records.map(r=>links.map(k=>quote(r.data[k]??'')).join(','))].join('\r\n')};
  }
  return {total,due:dueCount,records,people:staff,rights,paths:[],compose:back&&permitsCommunication(a,'email-compose.send')};
 }
 let items:Body[]=[b];
 if(op==='import'){
  try{items=parseRegister(String(b.csv),links).map(data=>({data,id:'',version:0}))}catch{return fail(400,'Invalid backlink CSV. Check header, quoting and 1–25 rows.')}
 }else if(op==='bulk'){
  if(!Array.isArray(b.items)||!b.items.length||b.items.length>25)return fail(400,'Select 1–25 records.');items=b.items;
 }else if(op!=='write')return fail(400,'Invalid operation.');
 const paths=back?(await publicEntities()).map(e=>origin+e.path):[];
 const ids=items.flatMap(item=>typeof item?.id==='string'&&item.id?[item.id]:[]);
 if(new Set(ids).size!==ids.length)return fail(400,'Select each record only once.');
 const locked=ids.length?(await c.query<Saved>('select id,version,data from welmity_admin.search_records where section=$1 and id=any($2::text[]) order by id for update',[section,ids])).rows:[];
 for(const item of items){
  if(!item||typeof item.id!=='string'||!item.data||typeof item.data!=='object'||Array.isArray(item.data))return fail(400,'Invalid research record.');
  const id=item.id||randomUUID(),input=item.data as Body;
  const old=locked.find(r=>r.id===id);
  if((item.id||op==='bulk')&&!old||item.version!==(old?.version??0))return fail(409,'Record changed. Refresh before editing.');
  const data:Fields={};
  for(const key of fields){
   const value=op==='bulk'?(['status','employee','followUp'].includes(key)&&input[key]?input[key]:old?.data[key]??''):input[key]??'';
   if(typeof value!=='string'||value.length>1200||/[<>\u0000-\u001f]/.test(value))return fail(400,'Use single-line plain text, maximum 1,200 characters per field.');data[key]=value.trim();
  }
  let url:URL;try{url=new URL(data.source)}catch{return fail(400,'Enter an absolute public source URL.')}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.href.length>900||!url.hostname.includes('.')||back&&/(^|\.)welmity\.com$/.test(url.hostname))return fail(400,'Use a public external source URL without credentials.');
  url.hash='';data.source=url.href;data.domain=url.hostname;
  if(Buffer.byteLength(data.source)+Buffer.byteLength(data.destination??'')>2100)return fail(400,'Shorten the source and destination URLs.');
  const observed=back?data.discovered:data.observed;
  if(!data.name||!dateOK(observed)||observed>day()||data.followUp&&!dateOK(data.followUp)||data.verified&&(!dateOK(data.verified)||data.verified>day()||data.verified<observed))return fail(400,'Name and valid observation dates required.');
  if(data.employee&&!staff.some(u=>u.id===data.employee))return fail(400,'Choose an active employee with access.');
  if(!(back?stages:['Open','In progress','Done','Archived']).includes(data.status))return fail(400,'Unknown status.');
  if(back&&(!data.discovery||data.destination&&!paths.includes(data.destination)&&!(old?.data.destination===data.destination&&['Lost','Archived'].includes(data.status))||data.status==='Acquired'&&(!data.destination||!data.verified||!data.evidence)))return fail(400,'Check discovery source and public destination. Acquired requires verification date, evidence and destination.');
  if(Buffer.byteLength(JSON.stringify(data))>15000)return fail(400,'Shorten this record.');
  await c.query(`insert into welmity_admin.search_records(section,id,version,data,actor) values($1,$2,$3,$4,$5) on conflict(section,id) do update set data=excluded.data,actor=excluded.actor,version=excluded.version,changed=clock_timestamp()`,[section,id,(old?.version??0)+1,data,a.id]);
  await log('search_'+op,id);
 }
 return {ok:true};
}
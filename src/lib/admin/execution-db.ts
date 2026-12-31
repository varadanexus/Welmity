import {createHash,randomBytes,randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import type {emsPolicy} from './ems-access-db';
import {partnerships} from './partnership-db';
import {verified} from './site-operations';
import {agreementTypes,relationships,methods,transitions} from './agreements';
import {adminOrigin} from './db';
import {compose} from './agreement-paper';

type Context={can:(m:string,k:string,id?:string)=>boolean;policy:Awaited<ReturnType<typeof emsPolicy>>;fail:(n:number,s:string)=>never;log:(ids:string[])=>Promise<void>;key:(x:unknown)=>string;date:(x:unknown)=>string|null;offset:number;sites:string[]|null;ids:string[]|null};
const A='hospital-agreements',P='hospital-partnerships',D='hospital-documents',S='welmity_admin.';
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const phase=`case when g.expires<current_date and coalesce(s.phase,'Draft') not in ('Cancelled','Terminated','Superseded','Draft','Under preparation') then 'Expired'
 when s.phase='Awaiting signatures' and exists(select from ${S}agreement_invites z where z.agreement=g.id and z.frozen=s.frozen and z.state='Signed') then 'Partially signed'
 else coalesce(s.phase,case when g.preparation='Prepared' then 'Under preparation' else 'Draft' end) end`;
const source=`from ${S}agreements g join ${S}hospital_partnerships p on p.id=g.partnership join ${S}hospital_master h on h.slug=g.party_key
 left join ${S}agreement_steps s on s.agreement=g.id and s.revision=g.revision where g.party_kind='Hospital' and ($1::text[] is null or g.id::text=any($1)) and ($2::text[] is null or g.party_key=any($2)) and ($3::text[] is null or p.id::text=any($3))`;
export async function executionDesk(c:PoolClient,a:Parameters<typeof emsPolicy>[1],b:Record<string,unknown>,ctx:Context){
 const {can,policy,fail,log,key,date,offset,sites,ids}=ctx,op=String(b.op),scope=[ids,sites,policy.ids(P)];
 const deny=()=>fail(403,'Agreement action unavailable.'),bad=(msg:string)=>fail(409,msg);
 const rows=async(sql:string,args:unknown[]=[])=>(await c.query(sql,args)).rows;
 const one=async(sql:string,args:unknown[]=[])=> (await rows(sql,args))[0];
 const windowed=(r:Record<string,unknown>[])=>({rows:r.slice(0,25),more:r.length>25});
 const text=(v:unknown,n=160)=>v==null?'':typeof v==='string'&&v.length<=n&&!/[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/.test(v.replaceAll('\r\n','\n'))?v.trim().replaceAll('\r\n','\n'):fail(400,`Check text (maximum ${n}).`);
 if(op==='library'||op==='template'){
  if(!can(A,'templates')||ids!==null)return deny();
  if(op==='library'){const data=await rows(`select series,version,title,body,happened from ${S}agreement_templates order by happened desc limit 26 offset $1`,[offset]);await log(data.map(x=>x.series));return windowed(data)}
  const series=b.series?text(b.series):randomUUID(),title=text(b.title),body=text(b.body,45000);
  if(!title||!body||!/^([a-f0-9-]{36})$/.test(series))return bad('Provide a title and template.');
  const last=await one(`select max(version) v from ${S}agreement_templates where series=$1`,[series]);
  if(b.series&&(!last.v||last.v!==b.version))return bad('Edit the latest template or duplicate this version.');
  await rows(`insert into ${S}agreement_templates(series,version,title,body) values($1,$2,$3,$4)`,[series,(last.v??0)+1,title,body]);await log([series]);return {saved:true};
 }
 if(!can(P,'read'))return deny();
 if(op==='register-view'){
  const order=b.sort==='Expiry'?'expires asc nulls last':b.sort==='Hospital'?'hospital':b.sort==='Oldest'?'id asc':'id desc';
  const result=await one(`with r as materialized (select g.id,g.reference,g.revision,g.agreement_type,g.provenance,g.relationship,g.expires::text,g.renewal::text,h.name hospital,p.name partner,${phase} phase ${source}),
   allrows as (select *,phase in ('Executed','Active','Suspended') and expires::date between current_date and current_date+60 upcoming,
    phase in ('Executed','Active','Suspended') and renewal::date<=current_date+30 due from r),
   filtered as (select * from allrows where strpos(lower(concat_ws(' ',reference,hospital,partner,agreement_type)),lower($4))>0 and ($5='' or phase=$5 or $5='Renewals' and due or $5='Expirations' and upcoming or $5='Pending signatures' and phase in ('Partially signed','Awaiting signatures')) and ($6='' or agreement_type=$6) order by ${order},id desc limit 26 offset $7)
   select (select json_agg(to_jsonb(f)||jsonb_build_object('id',f.id::text)) from filtered f) items,(select json_object_agg(phase,n) from (select phase,count(*) n from r group by phase)t) counts,count(*) total,count(*) filter(where upcoming) upcoming,count(*) filter(where due) due from allrows`,[...scope,text(b.term),text(b.state),text(b.type),offset]);
  const {items,...metrics}=result;await log((items??[]).map((x:{id:string})=>x.id));return {...windowed(items??[]),metrics};
 }
 const create=op==='save'&&!b.id,lookup=op==='party-info',id=create||lookup?'':key(b.id);
 if((create||lookup)?!can(A,'create')||ids!==null:!can(A,'read',id))return deny();
 const read=['workspace','files','journal'].includes(op);
 if(!read&&!lookup)await rows("select set_config('welmity.agreement_action',$1,true)",[create?'create':'edit']);
 const g=id?await one(`select g.id::text,g.reference,g.partnership::text,g.revision,g.provenance,g.agreement_type,g.legal_entity,g.counterparty_entity,g.scope,g.signatories,g.relationship,g.parent::text,g.effective::text,g.expires::text,g.renewal::text,g.commercial_revision,g.signing,g.execution,g.review,s.frozen,s.digest,s.packet,${phase} phase,h.name hospital,h.branch_name,p.name partner,p.stage,p.revision partner_revision,current_date::text today ${source} and g.id=$4 ${read?'':'for update of g'}`,[...scope,id]):null;
 if(id&&!g)return deny();
 const pt:string=g?.partnership??key(b.partnership);
 if(!can(P,'read',pt))return deny();
 const allowed=(k:string)=>can(A,k,id||undefined);
 const financial=allowed('commercial')&&can(P,'financial',pt)&&can(P,'history',pt);
 const documents=allowed('documents')&&can(D,'read');
 if(g?.commercial_revision&&!financial)return deny();
 const party=async()=>{
  const result=await partnerships(c,a,{id:pt,op:'detail'},fail);
  if(!('item' in result)||!result.item)return deny();
  const p=result.item as Record<string,any>;
  return {hospital:p.hospital,partner:p.name,managers:p.managers,representatives:p.representatives,orgs:p.orgs,provenance:p.provenance,stage:p.stage,versions:financial?p.versions:[],partner_revision:p.revision};
 };
 if(lookup){await log([pt]);return {item:await party()}}
 const fileScope=[id,policy.ids(D),can(D,'highly-restricted'),policy.ids(A),policy.ids(P),can(D,'history')];
 const files=`from ${S}agreement_documents d join ${S}agreement_document_versions v on v.document=d.id join ${S}confidential_objects o on o.id=v.custody
  join ${S}agreements target on target.id=$1 and target.party_key=d.file_hospital
  left join ${S}agreement_steps cur on cur.agreement=target.id and cur.revision=target.revision
  left join ${S}agreement_steps origin on origin.agreement=v.agreement and origin.revision=v.agreement_revision
  left join lateral (select l.frozen,l.purpose from ${S}agreement_file_links l where l.agreement=target.id and l.document=d.id and l.version=v.version order by (l.purpose in ('Signed agreement','Execution evidence')) desc,l.created_at desc limit 1) link on true
  where (d.agreement=target.id or link.purpose is not null) and ($2::text[] is null or d.id::text=any($2)) and ($3 or d.classification<>'Highly restricted') and not d.archived
  and (d.agreement is null or $4::text[] is null or d.agreement::text=any($4)) and (d.file_partnership is null or $5::text[] is null or d.file_partnership::text=any($5))
  and ($6 or v.version=(select max(version) from ${S}agreement_document_versions where document=d.id))`;
 const eligible=`(o.mime='application/pdf' and cur.frozen is not null and ((link.frozen=cur.frozen and link.purpose in ('Signed agreement','Execution evidence')) or (link.purpose is null and v.agreement=target.id and origin.frozen=cur.frozen and origin.phase in ('Ready for signing','Awaiting signatures'))))`;
 if(op==='files'){
  if(!documents)return deny();
  const data=await rows(`select d.id::text,d.title,d.reference,d.revision,v.version,coalesce(link.frozen,origin.frozen) frozen,link.purpose,${eligible} eligible,v.sha256,o.filename,o.mime ${files} order by d.id desc,v.version desc limit 26 offset $7`,[...fileScope,offset]);await log([id]);return windowed(data);
 }
 if(op==='journal'){
  if(!allowed('history'))return deny();
  const data=await rows(`select revision,phase,reason,digest,happened,frozen from ${S}agreement_steps where agreement=$1 order by revision desc limit 26 offset $2`,[id,offset]);await log([id]);return windowed(data);
 }
 const decisions=()=>rows(`select distinct on(slot) slot,case when state='Pending' and expires<=now() then 'Expired' else state end state,issued,expires,verified,decided,evidence from ${S}agreement_invites where agreement=$1 and frozen=$2 order by slot,issued desc`,[id,g.frozen]);
 if(op==='workspace'){
  const info=await party();await log([id]);
  if(g.parent&&!can(A,'read',g.parent))delete g.parent;
  const replies=g.frozen?await decisions():[];
  for(const person of g.signatories){delete person.email;if(!info.representatives.some((r:Record<string,string>)=>r.id===person.contact))delete person.contact}
  if(g.packet?.proof&&(!documents||!can(D,'read',g.packet.proof.id)||!await one(`select 1 ${files} and d.id=$7 and v.version=$8`,[...fileScope,g.packet.proof.id,g.packet.proof.version])))delete g.packet.proof;
  return {item:{...g,...info,replies,terms:g.frozen?undefined:await commercialText()}};
 }
 if(g&&b.revision!==g.revision)return bad('Revision changed. Reopen before continuing.');
 const step=async(item:{id:string;revision:number;reference:string},status:string,packet:object,frozen:number|null=null,digest:string|null=null,reason='')=>{
  await rows(`insert into ${S}agreement_steps(agreement,revision,phase,packet,frozen,digest,reason) values($1,$2,$3,$4,$5,$6,$7)`,[item.id,item.revision,status,packet,frozen,digest,reason]);
  await log([item.id]);return {item};
 };
 if(op==='save'){
  if(!allowed(create?'create':'edit')||g&&!['Draft','Under preparation'].includes(g.phase))return deny();
  const p=await one(`select p.hospital_slug,i.provenance from ${S}hospital_partnerships p join ${S}site_index i on i.hospital=p.hospital_slug where p.id=$1 and ($2::text[] is null or p.hospital_slug=any($2)) and p.stage not in ('Terminated','Expired') for share of p`,[pt,sites]);
  if(!p)return deny();
  const type=text(b.agreement_type),relation=create?text(b.relationship):g.relationship,parent=create&&relation!=='Original'?key(b.parent):null;
  if(!agreementTypes.includes(type)||!relationships.includes(relation))return bad('Choose a type and relationship.');
  if(relation==='Renewal'&&!allowed('renew'))return deny();
  if(parent&&(!can(A,'read',parent)||!await one(`select 1 from ${S}agreements where id=$1 and partnership=$2`,[parent,pt])))return deny();
  const commercial=create&&b.commercial?key(b.commercial):null;
  if(commercial){
   if(!financial)return deny();await rows("select set_config('welmity.partnership_financial','allowed',true)");
   if(!await one(`select 1 from ${S}partnership_terms where partnership=$1 and revision=$2`,[pt,commercial]))return deny();
  }
  const effective=date(b.effective),expires=date(b.expires),renewal=date(b.renewal);
  if(expires&&((effective&&effective>expires)||(renewal&&renewal>expires)))return bad('Check agreement dates.');
  if(!Array.isArray(b.signatories)||b.signatories.length<1||b.signatories.length>12)return bad('Supply 1–12 signatory slots.');
  const people=b.signatories.map((v,i)=>({identity:text(v?.identity),authority:text(v?.authority),contact:text(v?.contact),order:i+1}));
  const fields=[type,text(b.legal_entity),text(b.counterparty_entity),text(b.scope,5000),effective,expires,renewal,JSON.stringify(people)];
  const notice=Number(b.notice||0);if(!Number.isInteger(notice)||notice<0||notice>3650)return bad('Check notice days.');
  const packet={clauses:text(b.clauses,45000),obligations:text(b.obligations,5000),notice,custom:text(b.custom),method:methods.includes(String(b.method))?String(b.method):methods[0],order:b.order==='Parallel'?'Parallel':'Sequential'};
  const item=create?await one(`insert into ${S}agreements(agreement_type,legal_entity,counterparty_entity,scope,effective,expires,renewal,signatories,party_kind,party_key,partnership,provenance,relationship,parent,commercial_revision,preparation) values($1,$2,$3,$4,$5,$6,$7,$8,'Hospital',$9,$10,$11,$12,$13,$14,'Draft') returning id::text,reference,revision`,[...fields,p.hospital_slug,pt,p.provenance,relation,parent,commercial]):
   await one(`update ${S}agreements set agreement_type=$1,legal_entity=$2,counterparty_entity=$3,scope=$4,effective=$5,expires=$6,renewal=$7,signatories=$8,preparation='Draft',review='Pending' where id=$9 returning id::text,reference,revision`,[...fields,id]);
  return step(item,b.preparing===true?'Under preparation':'Draft',packet);
 }
 const packet=g.packet??{},people:Record<string,string>[]=g.signatories;
 if(op==='freeze'){
  if(!allowed('edit')||!['Draft','Under preparation'].includes(g.phase))return deny();
  if(!g.effective||g.expires&&g.expires<g.today||!g.scope||!g.legal_entity||!g.counterparty_entity||!packet.clauses||!packet.obligations||!methods.includes(packet.method)||g.agreement_type==='Custom agreement'&&!packet.custom||people.some(p=>!p.identity||!p.authority))return bad('Complete parties, dates, scope, obligations, clauses and signatories before freezing.');
  if(packet.method==='Electronic'){
   if(g.provenance!=='genuine'||!can(P,'communicate',pt))return bad('Electronic invitations require genuine records and communication access.');
   const reps=(await party()).representatives;
   for(const person of people){
    const rep=reps.find((r:Record<string,string>)=>r.id===person.contact&&r.name===person.identity&&r.permission==='coordination'&&r.method==='email');
    if(!rep?.email||!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(rep.email))return bad('Assign an authorized, active email representative to each signer.');
    person.email=rep.email.toLowerCase();
   }
   if(new Set(people.map(x=>x.email)).size!==people.length)return bad('Each signer requires a distinct mailbox.');
  }
  const frozen=g.revision+1,body=compose(g,packet,await commercialText());
  if(/\{\{[^{}]*\}\}/.test(body))return bad('Resolve unknown placeholders before freezing.');
  if(body!==b.reviewed)return bad('Agreement details changed. Reopen and review the latest text.');
  const item=await one(`update ${S}agreements set preparation='Prepared',signing=$2,signatories=$3 where id=$1 returning id::text,reference,revision`,[id,packet.method,JSON.stringify(people)]);
  return step(item,'Ready for signing',{...packet,body},frozen,hash(body));
 }
 async function commercialText(){
  let terms='No linked commercial revision';
  if(g.commercial_revision){
   await rows("select set_config('welmity.partnership_financial','allowed',true)");
   const t=await one(`select terms,version from ${S}partnership_terms where partnership=$1 and revision=$2`,[pt,g.commercial_revision]);if(!t)return deny();
   terms=`Commercial V${t.version} · R${g.commercial_revision}\n`+['model','currency','basis','scope','applies','fixed','rate','minimum','maximum','tiers','starts','expires','cycle','deadline','tax','taxRate','withholding','included','excluded','cancellation','refund'].filter(k=>t.terms[k]).map(k=>`${k}: ${t.terms[k]}`).join('\n');
  }
  return terms;
 }
 if(op==='invite'||op==='revoke'){
  if(!allowed('invite')||!can(P,'communicate',pt)||!['Awaiting signatures','Partially signed'].includes(g.phase)||g.signing!=='Electronic'||g.provenance!=='genuine')return deny();
  const slot=Number(b.slot),person=people[slot];if(!Number.isInteger(slot)||!person)return deny();
  const args=[id,g.frozen,slot];
  if(op==='invite'){
   if(b.authorized!==true||adminOrigin().origin!=='https://www.welmity.com')return deny();
   const reps=(await party()).representatives;
   if(!reps.some((r:Record<string,string>)=>r.id===person.contact&&r.email?.toLowerCase()===person.email&&r.method==='email'&&r.permission==='coordination'))return deny();
   const recent=await one(`select count(*)::int n,bool_or(issued>now()-interval '2 minutes') cooling from ${S}agreement_invites where agreement=$1 and frozen=$2 and slot=$3 and issued>now()-interval '1 day'`,args);
   if(recent.cooling||recent.n>=3)return bad('Allow two minutes between invitations; maximum three per signer per day.');
   const prior=await decisions();if(prior.some(r=>r.slot===slot&&r.state==='Signed')||packet.order==='Sequential'&&prior.filter(r=>r.slot<slot&&r.state==='Signed').length!==slot)return bad('Check signing order and completed signatures.');
  }
  await rows(`update ${S}agreement_invites set state=case when expires<=now() then 'Expired' else 'Revoked' end,decided=now(),ticket=null,code=null where agreement=$1 and frozen=$2 and slot=$3 and state='Pending'`,args);
  await log([id,String(slot)]);if(op==='revoke')return {saved:true};
  const secret=randomBytes(32).toString('hex');
  await rows(`insert into ${S}agreement_invites(agreement,frozen,slot,token,digest,body,person) values($1,$2,$3,$4,$5,$6,$7)`,[...args,hash(secret),g.digest,packet.body,person]);
  return {delivery:{email:person.email,link:`https://www.welmity.com/api/agreement-sign#${secret}`}};
 }
 if(op==='activate-partner'){
  if(!allowed('activate')||!can(P,'edit',pt)||!can(P,'review',pt)||!financial)return deny();
  if(g.phase!=='Active'||g.execution!=='Executed'||g.provenance!=='genuine'||!g.commercial_revision||g.stage!=='Agreement execution pending'||b.partner_revision!==g.partner_revision||!['Memorandum of understanding','Commercial agreement','Service agreement','Referral agreement','Custom agreement'].includes(g.agreement_type)||g.relationship==='Termination')return bad('Requires an active, genuine governing agreement linked to current execution-ready terms and a pending partnership.');
  await rows("select set_config('welmity.partnership_financial','allowed',true),set_config('welmity.partnership_action','activate',true),set_config('welmity.partnership_event',$1,true)",[JSON.stringify({agreement:g.reference,revision:g.frozen,digest:g.digest})]);
  const ready=await one(`select 1 from ${S}hospital_partnerships p join ${S}hospital_master h on h.slug=p.hospital_slug join ${S}site_index i on i.hospital=h.slug join ${S}partnership_terms t on t.partnership=p.id and t.revision=$2
   where p.id=$1 and ${verified} and p.stage='Agreement execution pending' and p.details->>'preparation'<>'' and p.details->>'execution'<>'' and p.details->>'signatories'<>''
   and cardinality(p.managers)>0 and cardinality(p.representatives)>0 and (p.starts is null or p.starts<=current_date) and (p.expires is null or p.expires>=current_date)
   and t.state='Awaiting execution' and t.terms->>'starts'<=current_date::text and coalesce(nullif(t.terms->>'expires',''),'9999-12-31')>=current_date::text
   and not exists(select from ${S}partnership_terms n where n.partnership=p.id and n.arrangement=t.arrangement and n.version>t.version) for update of p`,[pt,g.commercial_revision]);
  if(!ready)return bad('Recheck hospital verification, assignments, dates and latest reviewed commercial terms.');
  if(!await one(`update ${S}hospital_partnerships set stage='Active',revision=revision+1,updated_at=now() where id=$1 and revision=$2 returning id`,[pt,g.partner_revision]))return bad('Partnership changed.');
  await log([id]);return {item:{id}};
 }
 if(op!=='transition')return deny();
 const next=text(b.next),reason=text(b.reason,2000);
 if(!transitions[g.phase]?.includes(next))return bad('Transition unavailable. Refresh the agreement.');
 if(!allowed(next==='Executed'?'execute':next==='Awaiting signatures'?'invite':next==='Active'?'activate':next==='Superseded'?'renew':'terminate'))return deny();
 if(['Terminated','Superseded','Suspended','Cancelled'].includes(next)&&!reason)return bad('Record the effective reason and supporting reference.');
 if(next==='Active'&&(!g.effective||g.effective>g.today))return bad('The effective date has not arrived.');
 if(next==='Cancelled')await rows(`update ${S}agreement_invites set state='Revoked',decided=now(),ticket=null,code=null where agreement=$1 and state='Pending'`,[id]);
 if(next==='Executed'){
  if(!documents||!can(D,'download',key(b.file))||b.confirmed!==true||!reason)return bad('Review the signed PDF, confirm evidence and record its source.');
  const file=await one(`select d.id::text,d.reference,v.version,v.sha256 ${files} and d.id=$7 and v.version=$8 and ${eligible} and v.sha256=$9`,[...fileScope,b.file,b.version,text(b.sha256,64)]);
  if(!file)return bad('Select a verified signed PDF uploaded against the current revision.');
  const electronic=g.signing==='Electronic',replies=electronic?await decisions():[];
  const signed=people.map((p,index)=>{
   if(electronic){const reply=replies.find(x=>x.slot===index&&x.state==='Signed');if(!reply)return bad('All signatures are required.');return reply}
   const signedOn=date(Array.isArray(b.dates)?b.dates[index]:null);if(!signedOn||signedOn>g.today)return bad('Enter each actual signing date.');return {identity:p.identity,authority:p.authority,signedOn};
  });
  packet.proof={...file,frozen:g.frozen,digest:g.digest,signed,source:reason,method:g.signing};
 }
 const item=await one(`update ${S}agreements set execution=$2 where id=$1 returning id::text,reference,revision`,[id,next==='Executed'?'Executed':g.execution]);
 return step(item,next,packet,g.frozen,g.digest,reason);
}
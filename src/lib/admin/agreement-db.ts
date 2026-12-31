import type {PoolClient} from 'pg';
import {emsPolicy} from './ems-access-db';
import {employeeProjection} from './employee-projection';
import {orgAllows} from './org-grants';
import {classifications,agreementTypes,relationships} from './agreements';
import {executionDesk} from './execution-db';

type Row=Record<string,unknown>;
type Fail=(status:number,message:string)=>never;
const A='hospital-agreements',D='hospital-documents',P='hospital-partnerships';
export async function agreements(c:PoolClient,a:Parameters<typeof emsPolicy>[1],b:Row,fail:Fail){
 const docs=b.action===D,page=docs?D:A,op=String(b.op),policy=await emsPolicy(c,a);
 const deny=()=>fail(403,'Access unavailable.');
 const can=(m:string,k:string,id?:string)=>policy.allows(m,'read',id)&&policy.allows(m,k,id)&&
  (a.is_owner||k==='read'||a.permissions.includes(m+'.selected')&&a.permissions.includes(m+'.'+k)&&
   (!['create','edit','review','upload','replace','archive','manage','templates','invite','execute','activate','renew','terminate','communicate'].includes(k)||a.permissions.includes(m+'.write')));
 if(a.qa_account||a.must_change_password||!can(page,'read'))return deny();
 const query=async(sql:string,args:unknown[]=[])=>(await c.query(sql,args)).rows;
 const one=async(sql:string,args:unknown[]=[])=> (await query(sql,args))[0];
 const text=(v:unknown,n=160)=>typeof v==='string'&&v.trim()&&v.length<=n&&!/[\u0000-\u001f]|https?:|www\.|drive\.google/i.test(v)?v.trim():fail(400,'Check required text, length and remove links.');
 const key=(v:unknown)=>typeof v==='string'&&/^[1-9]\d{0,16}$/.test(v)?v:fail(400,'Select a record.');
 const date=(v:unknown)=>{if(!v)return null;const d=text(v,10);if(!/^\d{4}-\d\d-\d\d$/.test(d)||d<'1900-01-01'||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)fail(400,'Check dates.');return d};
 const offset=Number(b.offset??0);if(!Number.isSafeInteger(offset)||offset<0||offset>100000)fail(400,'Invalid window.');
 const log=async(targets:string[])=>{await query('insert into welmity_admin.agreement_access(resource,operation,targets) values($1,$2,$3)',[page,op,targets])};
 const list=async(rows:Record<string,string>[])=>{await log(rows.slice(0,25).map(r=>r.id));return {rows:rows.slice(0,25),more:rows.length>25}};
 await query("select set_config('welmity.agreement_access','allowed',true)");
 const sites=policy.lookupCeiling('hospitals'),ids=policy.ids(page),high=docs&&can(D,'highly-restricted');
 if(!docs&&!['history','parties','versions','parents'].includes(op))return executionDesk(c,a,b,{can,policy,fail,log,key,date,offset,sites,ids});
 if(!docs&&op==='versions'&&!can(A,'commercial'))return deny();
 const filter=`($1::text[] is null or r.id::text=any($1)) and ($2::text[] is null or ${docs?'h.slug':'g.party_key'}=any($2)) and ${docs?"(r.agreement is null or g.party_kind='Hospital')":"g.party_kind='Hospital'"} ${docs&&!high?"and r.classification<>'Highly restricted'":''}`;
 const source=docs?`welmity_admin.agreement_documents r left join welmity_admin.agreements g on g.id=r.agreement
  join welmity_admin.hospital_master h on h.slug=coalesce(r.file_hospital,g.party_key) join welmity_admin.site_index i on i.hospital=h.slug`:'welmity_admin.agreements r join welmity_admin.agreements g on g.id=r.id';
 const summary=docs?`i.provenance,r.classification,r.legal_hold,r.archived,r.retain_until::text,r.title,r.category,r.file_hospital is not null uploaded,
  'WLM-HSP-'||lpad(h.hospital_number::text,greatest(6,length(h.hospital_number::text)),'0') hospital_ref`:`g.provenance,r.agreement_type,r.preparation,r.review,r.expires::text`;
 const cols=`r.id::text,r.reference,r.revision,${summary}`;
 if(docs&&['file-sites','file-partners','file-agreements'].includes(op)){
  if(ids!==null||!can(D,'upload'))return deny();
  if(op==='file-sites')return list(await query(`select h.slug id,h.name,i.provenance,'WLM-HSP-'||lpad(h.hospital_number::text,greatest(6,length(h.hospital_number::text)),'0') reference from welmity_admin.hospital_master h join welmity_admin.site_index i on i.hospital=h.slug where ($1::text[] is null or h.slug=any($1)) order by h.hospital_number limit 26 offset $2`,[sites,offset]));
  if(op==='file-partners')return list(await query(`select p.id::text,p.name,i.provenance from welmity_admin.hospital_partnerships p join welmity_admin.site_index i on i.hospital=p.hospital_slug where p.hospital_slug=$1 and ($2::text[] is null or p.hospital_slug=any($2)) and ($3::text[] is null or p.id::text=any($3)) order by p.id desc limit 26 offset $4`,[text(b.partnership),sites,policy.ids(P),offset]));
  return list(await query(`select id::text,reference,revision,provenance from welmity_admin.agreements where party_kind='Hospital' and ($1::text[] is null or id::text=any($1)) and ($2::text[] is null or party_key=any($2)) and ($3::text[] is null or partnership::text=any($3)) order by id desc limit 26 offset $4`,[policy.ids(A),sites,policy.ids(P),offset]));
 }
 if(docs&&op==='list'){
  const term=String(b.term??'').trim().toUpperCase(),level=String(b.level??''),state=String(b.state??'');
  if(term.length>100||(level&&!classifications.includes(level))||!['','active','held','archived','uploaded','declared'].includes(state))return fail(400,'Check search and filters.');
  return list(await query(`select ${cols} from ${source} where ${filter}
   and ($4='' or strpos(upper(concat_ws(' ',r.reference,r.title,r.category)),$4)>0) and ($5='' or r.classification=$5)
   and ($6='' or ($6='active' and not r.archived and not r.legal_hold) or ($6='held' and r.legal_hold) or ($6='archived' and r.archived) or ($6='uploaded' and r.file_hospital is not null) or ($6='declared' and r.file_hospital is null))
   order by r.id desc limit 26 offset $3`,[ids,sites,offset,term,level,state]));
 }
 if(op==='list')return list(await query(`select ${cols} from ${source} where ${filter} order by r.id desc limit 26 offset $3`,[ids,sites,offset]));
 const partySource=`from welmity_admin.hospital_partnerships p join welmity_admin.site_index i on i.hospital=p.hospital_slug where ($1::text[] is null or p.id::text=any($1)) and ($2::text[] is null or p.hospital_slug=any($2)) and p.stage not in ('Terminated','Expired')`;
 const partyArgs=[policy.ids(P),sites];
 if(!docs&&['parties','versions','create'].includes(op)){
  if(!can(A,'create')||!can(P,'read'))return deny();
  if(op==='parties')return list(await query(`select p.id::text,p.name,i.provenance ${partySource} order by p.id desc limit 26 offset $3`,[...partyArgs,offset]));
  const pt=key(b.partnership);
  if(!can(P,'read',pt))return deny();
  const party=await one(`select p.hospital_slug,i.provenance ${partySource} and p.id=$3 for share of p`,[...partyArgs,pt]);
  if(!party)return deny();
  let revision=null;
  if(op==='versions'||b.commercial){
   if(!can(P,'financial',pt))return deny();
   await query("select set_config('welmity.partnership_financial','allowed',true)");
   const terms=`from welmity_admin.partnership_terms t where partnership=$1 ${can(P,'history',pt)?'':'and not exists(select from welmity_admin.partnership_terms n where n.partnership=t.partnership and n.arrangement=t.arrangement and n.version>t.version)'}`;
   if(op==='versions')return list(await query(`select revision::text id,version,state,terms->>'model' model ${terms} order by revision desc limit 26 offset $2`,[pt,offset]));
   revision=key(b.commercial);if(!await one(`select 1 ${terms} and revision::text=$2`,[pt,revision]))return deny();
  }
  const relation=text(b.relationship),parent=relation==='Original'?null:key(b.parent);
  if(!relationships.includes(relation))fail(400,'Choose a relationship.');
  if(parent&&(!can(A,'read',parent)||!await one('select 1 from welmity_admin.agreements where id=$1 and partnership=$2',[parent,pt])))return deny();
  const fields=draft(b,fail,text,date);
  await action();
  return receipt(await one(`insert into welmity_admin.agreements(party_kind,party_key,provenance,partnership,commercial_revision,relationship,parent,agreement_type,legal_entity,counterparty_entity,scope,effective,expires,renewal,preparation,signatories)
   values('Hospital',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id::text,reference,revision`,[party.hospital_slug,party.provenance,pt,revision,relation,parent,...fields]));
 }
 async function action(hash=''){await query("select set_config('welmity.agreement_action',$1,true),set_config('welmity.agreement_digest',$2,true)",[op,hash])}
 async function receipt(row:{id:string;reference:string;revision:number}){if(!row)return fail(409,'Record changed. Reopen it.');await log([row.id]);return {item:row}}
 const digest=()=>{const value=text(b.sha256,64).toLowerCase();return /^[a-f0-9]{64}$/.test(value)?value:fail(400,'Provide a SHA-256 digest (64 hexadecimal characters).')};
 if(op==='parents'){
  if(!can(page,docs?'manage':'create')||!can(A,'read'))return deny();
  return list(await query(`select id::text,reference,provenance from welmity_admin.agreements where party_kind='Hospital' and ($1::text[] is null or id::text=any($1)) and ($2::text[] is null or party_key=any($2)) and ($3::bigint is null or partnership=$3) order by id desc limit 26 offset $4`,[policy.ids(A),sites,docs?null:key(b.partnership),offset]));
 }
 if(docs&&op==='register'){
  const agreement=key(b.agreement),level=text(b.classification);
  if(ids!==null||!can(D,'manage')||!can(A,'read',agreement)||level==='Highly restricted'&&!high)return deny();
  if(!classifications.includes(level))return fail(400,'Select a valid document classification.');
  const hash=digest(),until=date(b.retain_until);
  // FOR SHARE also requires UPDATE visibility under the agreement write policy.
  await action(hash);
  const parent=await one(`select revision from welmity_admin.agreements where id=$1 and party_kind='Hospital' and ($2::text[] is null or party_key=any($2)) for share`,[agreement,sites]);
  if(!parent)return fail(409,'Agreement unavailable. Check the agreement selection before retrying.');
  // The route serializes writes with a transaction advisory lock. Include prior versions on retries.
  if(await one(`select 1 from welmity_admin.agreement_document_versions where agreement=$1 and sha256=$2 limit 1`,[agreement,hash]))
   return fail(409,'Registration conflict. Check the agreement and fingerprint with the register manager.');
  return receipt(await one(`insert into welmity_admin.agreement_documents(agreement,classification,retain_until,legal_hold) values($1,$2,$3,$4) returning id::text,reference,revision`,[agreement,level,until,b.legal_hold===true]));
 }
 const id=key(b.id),write=!['detail','history'].includes(op)&&!(docs&&op==='activity');
 if(!can(page,'read',id))return deny();
 if(docs&&write){
  const permission=op==='archive'?'archive':op==='fingerprint'?'replace':op==='protect'?'manage':null;
  if(!permission||!can(D,permission,id))return deny();
  await action(op==='fingerprint'?digest():'');
 }else if(write){
  // FOR UPDATE applies the write policy even though this is still a SELECT.
  if(!['edit','review'].includes(op)||!can(A,op,id))return deny();
  await action();
 }
 const row=await one(`select ${cols},${docs?'g.reference agreement_ref,r.description,r.agreement::text,coalesce(r.file_partnership,g.partnership)::text partnership':`g.partnership::text,g.commercial_revision,g.relationship,g.parent::text,g.legal_entity,g.counterparty_entity,g.scope,g.signatories,g.effective::text,g.renewal::text,g.signing,g.execution`} from ${source} where ${filter} and r.id=$3 ${write?'for update of r':''}`,[ids,sites,id]);
 if(!row)return fail(404,'Record not found or outside your current access. Check the register.');
 if(op==='detail'){
  if(!docs){
   if(!can(P,'read',row.partnership)){delete row.commercial_revision;delete row.partnership}
   else if(!can(P,'financial',row.partnership)||!can(P,'history',row.partnership))delete row.commercial_revision;
   if(row.parent&&!can(A,'read',row.parent))delete row.parent;
  }else{
   const version=await one(`select v.version,v.sha256,v.agreement_revision,o.filename,o.mime,o.bytes from welmity_admin.agreement_document_versions v left join welmity_admin.confidential_objects o on o.id=v.custody where v.document=$1 order by v.version desc limit 1`,[id]);
   Object.assign(row,version);
   if(!row.agreement||!can(A,'read',row.agreement)){delete row.agreement_ref;delete row.agreement_revision}
   delete row.agreement;
   if(!row.partnership||!can(P,'read',row.partnership))delete row.partnership;
  }
  await log([id]);return {item:row};
 }
 if(op==='history'||docs&&op==='activity'){
  if(!can(page,'history',id))return deny();
  const events=docs?'agreement_document_events':'agreement_events';
  const ep=a.is_owner?null:await employeeProjection(c);
  const visible=ep?.restricted?(Number(ep.name??0)>0?'u.id is not null and welmity_admin.employee_visible(u.id)':'false'):'u.id is not null';
  const title=['memberships','designations','positions'].every(k=>orgAllows(a,k));
  if(op==='activity'){
   await query("select set_config('welmity.file_history',$1,true)",[id]);
   const rows=await query(`select e.operation action,e.targets[2] version,e.happened,case when ${visible} then u.display_name end employee,
    case when ${visible} then ${title?'welmity_admin.site_event_title(e.actor,e.happened)':'null::text'} end designation
    from welmity_admin.agreement_access e left join welmity_admin.users u on u.id=e.actor where resource='hospital-documents' and operation in ('preview','download') and targets[1]=$1 order by happened desc limit 26 offset $2`,[id,offset]);
   await log([id]);return {rows:rows.slice(0,25),more:rows.length>25};
  }
  const history=await query(`select e.revision,e.action,e.happened,case when ${visible} then u.display_name end employee,
   case when ${visible} then ${title?'welmity_admin.site_event_title(e.actor,e.happened)':'null::text'} end designation,
   ${docs?"e.snapshot->>'legal_hold' held,e.snapshot->>'retain_until' retention,v.version,v.sha256,o.filename,o.mime":"e.snapshot->>'preparation' preparation,e.snapshot->>'review' review"}
   from welmity_admin.${events} e left join welmity_admin.users u on u.id=e.actor ${docs?'left join welmity_admin.agreement_document_versions v on v.document=e.document and v.document_revision=e.revision left join welmity_admin.confidential_objects o on o.id=v.custody':''}
   where e.${docs?'document':'agreement'}=$1 order by e.revision desc limit 26 offset $2`,[id,offset]);
  await log([id]);return {rows:history.slice(0,25),more:history.length>25,currentRevision:row.revision};
 }
 if(b.revision!==row.revision)return fail(409,'A newer revision exists. Your changes were not saved. Compare with the latest revision before retrying.');
 if(!docs&&op==='edit'){
  const fields=draft(b,fail,text,date);
  return receipt(await one(`update welmity_admin.agreements set agreement_type=$2,legal_entity=$3,counterparty_entity=$4,scope=$5,effective=$6,expires=$7,renewal=$8,preparation=$9,signatories=$10,review='Pending' where id=$1 and revision=$11 returning id::text,reference,revision`,[id,...fields,row.revision]));
 }
 if(!docs&&op==='review'&&row.preparation==='Prepared'&&['Reviewed','Returned'].includes(String(b.review))){
  return receipt(await one(`update welmity_admin.agreements set review=$2 where id=$1 returning id::text,reference,revision`,[id,b.review]));
 }
 if(docs&&write){
  if(row.archived)return fail(409,'Archived documents cannot be changed.');
  if(row.uploaded&&op==='fingerprint')return fail(409,'Upload a new version instead of declaring a digest.');
  if(row.legal_hold&&op!=='protect')return fail(409,'Legal hold prevents this change.');
  if(op==='protect'&&row.legal_hold&&b.legal_hold!==true)return fail(409,'An active legal hold cannot be released through this workspace.');
  const until=op==='protect'?date(b.retain_until):row.retain_until;
  if(row.retain_until&&(!until||until<row.retain_until))return fail(409,'Retention cannot be shortened.');
  if(op==='protect'&&until===row.retain_until&&row.legal_hold===(b.legal_hold===true))return fail(409,'Retention and legal hold are unchanged. Nothing was saved.');
  return receipt(await one(`update welmity_admin.agreement_documents set archived=$2,retain_until=$3,legal_hold=legal_hold or $4 where id=$1 and (not $2 or retain_until is null or retain_until<current_date) returning id::text,reference,revision`,[id,op==='archive',until,op==='protect'&&b.legal_hold===true]));
 }
 return deny();
}

function draft(b:Row,fail:Fail,text:(v:unknown,n?:number)=>string,date:(v:unknown)=>string|null){
 const type=text(b.agreement_type),prep=text(b.preparation),start=date(b.effective),end=date(b.expires),renew=date(b.renewal);
 if(!agreementTypes.includes(type)||!['Draft','Prepared'].includes(prep)||end&&((start&&start>end)||(renew&&renew>end)))fail(400,'Check type, preparation and dates.');
 if(!Array.isArray(b.signatories)||!b.signatories.length||b.signatories.length>12)return fail(400,'Supply 1–12 proposed signatories.');
 const people=b.signatories.map((p,i)=>{
  if(!p?.identity?.trim?.()||!p?.authority?.trim?.())return fail(400,`Signatory ${i+1}: enter both a name and authority or capacity.`);
  return {identity:text(p.identity),authority:text(p.authority),order:i+1};
 });
 return [type,text(b.legal_entity),text(b.counterparty_entity),text(b.scope,1200),start,end,renew,prep,JSON.stringify(people)];
}
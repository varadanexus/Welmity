import type {PoolClient} from 'pg';
import {networkAccess} from './network-access-db';
import {employeeProjection} from './employee-projection';
import {hospitalDesk} from './site-operations';
import {canAccessDirectory} from './contact-directory';
import {addresses,campusKey,campusMatch,invalid,labels,normalize,page,stages,type Fields,type CampusMatch} from './outreach-fields';

type Row=Record<string,unknown>;
type Actor=Parameters<typeof networkAccess>[1];
type Reject=(status:number,message:string)=>never;
const table='welmity_admin.hospital_prospects',history='welmity_admin.outreach_revisions';
const today=`(now() at time zone welmity_admin.site_clock())::date::text`;
const shape=(v:unknown):v is Row=>!!v&&typeof v==='object'&&!Array.isArray(v);
export async function outreach(c:PoolClient,a:Actor,b:Row,fail:Reject){
 const p=await networkAccess(c,a),op=String(b.op),scope=p.ids(page);
 const can=(action:string,id?:string)=>p.can(page,action,id)&&(a.is_owner||a.permissions.includes(page+'.selected')&&(action==='read'||a.permissions.includes(page+'.write')));
 const requireAction=(action:string,id?:string)=>{if(!can(action,id))fail(403,'Outreach action unavailable.')};
 if(a.qa_account||a.must_change_password)fail(403,'Outreach unavailable.');requireAction('read');
 const rows=async(sql:string,args:unknown[]=[])=>{
  try{return (await c.query(sql,args)).rows}
  catch(e){
   if(['summary','list','detail','history','lookup'].includes(op)&&(e as {code?:string})?.code==='57014'){
    console.error('Outreach read cancelled',{op,sqlstate:'57014'});
    fail(503,'Outreach read interrupted. Please retry.');
   }
   throw e;
  }
 };
 const one=async(sql:string,args:unknown[]=[])=>(await rows(sql,args))[0];
 const text=(v:unknown,n=150)=>v==null?'':typeof v==='string'&&v.length<=n&&!v.includes('\0')?v.trim():fail(400,'Check field length.');
 const idOf=(v:unknown)=>typeof v==='string'&&/^\d{1,17}$/.test(v)?v:fail(400,'Invalid prospect.');
 const ep=a.is_owner?null:await employeeProjection(c);
 const visible=ep?.restricted?`welmity_admin.employee_visible(u.id) and ${Number(ep.name??0)>=1?'true':'false'}`:'true';
 const employee=`from welmity_admin.users u where u.active and not u.qa_account and not u.must_change_password and ${visible}`;
 const directory=canAccessDirectory(a,'business')&&p.can('directory-business','read')&&(a.is_owner||a.permissions.includes('directory-business.read'));
 const contacts=`from welmity_admin.directory_business_contacts d where d.status='active' and d.category='business' and d.expires_at>now() and ($1::uuid[] is null or d.id=any($1))`;
 const contactScope=p.ids('directory-business');
 const q=text(b.q,120),offset=Number(b.offset??0);
 if(!Number.isSafeInteger(offset)||offset<0||offset>1000000)fail(400,'Invalid page.');
 if(op==='lookup'){
  if(b.kind==='lead'){requireAction('convert');return hospitalDesk(c,a,{page:'hospitals',op:'lookup',kind:'lead',q},fail)}
  if(b.kind==='contact'){
   if(!directory||!can('edit')&&!can('create'))fail(403,'Directory unavailable.');
   return {rows:await rows(`select d.id,d.name,d.organization ${contacts} and strpos(lower(concat_ws(' ',d.name,d.organization,d.phone,d.email)),lower($2))>0 order by d.name limit 25`,[contactScope,q])};
  }
  requireAction('assign');return {rows:await rows(`select u.id,u.display_name name ${employee} and strpos(lower(u.display_name),lower($1))>0 order by name limit 25`,[q])};
 }
 const scoped=`($1::text[] is null or t.id::text=any($1))`;
 const manager=`(select u.display_name from welmity_admin.users u where u.id=t.manager and ${visible})`;
 const projection=`t.id::text,t.revision,t.fields,t.hospital,t.archived,${manager} as employee,t.updated_at`;
 if(op==='list'){
  const sort=text(b.sort),order=Object.hasOwn(labels,sort)?`lower(t.fields->>'${sort}')`:sort==='employee'?'employee':sort==='id'?'t.id':'t.updated_at';
  const where=`from ${table} t where ${scoped} and t.archived=$2 and ($3='' or strpos(lower(t.fields::text||' '||coalesce(${manager},'')||' WLM-PR-'||t.id),lower($3))>0)
   and ($4='' or t.fields->>'status'=$4) and ($5='' or t.fields->>'priority'=$5 or t.fields->>'wave'=$5)
   and ($6='' or (t.fields->>'status' not in ('Converted','Not interested') and nullif(t.fields->>'next','') is not null and t.fields->>'next'${b.due==='today'?'=':'<'}(select ${today})))`;
  const args=[scope,b.archived===true,q,text(b.status),text(b.priority),text(b.due)];
  const data=await rows(`select ${projection},count(*) over()::int total ${where} order by ${order} ${b.asc===true?'asc':'desc'} nulls last,t.id limit 25 offset ${offset}`,args);
  return {rows:data,total:data[0]?.total??(offset? (await one(`select count(*)::int total ${where}`,args)).total:0),directory};
 }
 if(op==='summary'){
  // site_clock resolves the authorized organization time zone. Never scan it per prospect.
  const metric=await one(`with clock as materialized (select ${today} as day),
   s as (select fields f,fields->>'status' stage,fields->>'next' due,${manager} employee from ${table} t where ${scoped} and not archived),
   g as (select k,coalesce(nullif(v,''),'Unknown / unassigned') label,count(*) n,count(*) filter(where stage='Converted') won,count(*) filter(where stage='Interested') interested from s cross join lateral (values ('City',f->>'city'),('State',f->>'state'),('Employee',employee),('Stage',stage),('Priority',coalesce(nullif(f->>'priority',''),f->>'wave'))) x(k,v) group by 1,2)
   select (select day from clock) today,count(*)::int total,count(*) filter(where stage not in ('Not interested','Converted') and due=(select day from clock))::int due,
   count(*) filter(where stage not in ('Not interested','Converted') and nullif(due,'')<(select day from clock))::int late,
   count(*) filter(where coalesce(nullif(f->>'certificate',''),nullif(f->>'evidence','')) is not null)::int evidence,
   count(*) filter(where coalesce(nullif(f->>'deskPhone',''),nullif(f->>'deskEmail','')) is not null)::int desk,
   (select jsonb_agg(to_jsonb(g) order by n desc,label) from g) groups from s`,[scope]);return metric;
 }
 if(op==='export'||op==='recipients'){
  const action=op==='export'?'export':'communicate';requireAction(action);
  if(!Array.isArray(b.ids)||!b.ids.length||b.ids.length>100)return fail(400,'Select 1–100 prospects.');
  const ids=b.ids.map(idOf);ids.forEach(id=>requireAction(action,id));
  const data=await rows(`select ${projection} from ${table} t where ${scoped} and t.id=any($2::bigint[]) order by t.id`,[scope,ids]);
  if(data.length!==ids.length)fail(409,'Selection changed.');
  await c.query(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,$2,$3,$4)`,[a.id,page,op,String(ids.length)]);
  if(op==='export')return {rows:data};
  if(data.some(r=>r.archived||['Converted','Not interested'].includes(r.fields.status)))fail(409,'Remove closed prospects.');
  return {emails:Array.from(new Set(data.flatMap(r=>addresses(r.fields.email).map(v=>v.toLowerCase()))))};
 }
 const event=async(kind:string,note='')=>{await c.query(`select set_config('welmity.outreach_event',$1,true),set_config('welmity.outreach_note',$2,true)`,[kind,note])};
 const get=async(id:string,write=false)=>{
  requireAction('read',id);const record=await one(`select * from ${table} where id=$1 ${write?'for update':''}`,[id]);
  if(!record)fail(404,'Prospect unavailable.');return record;
 };
 if(op==='handover'){
  const site=text(b.site);if(!p.allows('hospitals','read',site))fail(403,'Hospital unavailable.');
  const item=await one(`select ${projection} from ${table} t where ${scoped} and t.hospital=$2`,[scope,site]);
  return item&&can('read',item.id)?{item}:{rows:[]};
 }
 if(op==='detail'||op==='history'){
  const id=idOf(b.id);requireAction('read',id);
  if(op==='history'){
   const events=await rows(`select r.revision,r.happened,r.event,r.note,case when ${visible} then u.display_name end actor,r.snapshot->'fields' fields
    from ${history} r left join welmity_admin.users u on u.id=r.actor
    where r.prospect=$1 order by r.revision desc limit 21 offset $2`,[id,offset]);
   return {events:events.slice(0,20),more:events.length>20};
  }
  const link=directory?`(select jsonb_build_object('name',d.name,'organization',d.organization,'phone',d.phone,'email',d.email) ${contacts} and d.id=t.directory_id)`:'null';
  const record=await one(`select ${projection},${link} as contact from ${table} t where t.id=${directory?'$2':'$1'}`,directory?[contactScope,id]:[id]);
  if(!record)return fail(404,'Prospect unavailable.');
  const {contact,...item}=record;
  return {item,contact,directory};
 }
 function fields(input:unknown){
  if(!shape(input))return fail(400,'Fields required.');
  const f:Fields={};for(const [k,v] of Object.entries(input)){
   if(!Object.hasOwn(labels,k)||typeof v!=='string')fail(400,'Invalid field.');
   if(text(v,2000))f[k]=text(v,2000);
  }
  return f;
 }
 async function match(f:Fields,exclude='0',source:string|null=null){
  const key=campusKey(f);
  // One snapshot per candidate, including earlier writes in this import transaction.
  const found=await one(`select
   (select prospect::text from ${history} where $5::text is not null and event='Source linked' and note=$5 limit 1) prior_id,
   (select to_jsonb(e) from (select id::text,revision,archived,hospital,fields from ${table} where campus_key=$1 and id<>$2) e) exact_match,
   (select jsonb_agg(h) from (select slug,name,city,branch_name campus,address from welmity_admin.hospital_master where lower(city)=lower($3) or lower(name)=lower($4) limit 501) h) registered,
   (select jsonb_agg(p) from (select id::text,revision,archived,hospital,
     jsonb_build_object('name',name,'city',fields->>'city','address',fields->>'address','campus',fields->>'campus',
       'locality',fields->>'locality','lead',fields->>'lead','group',fields->>'group') fields
     from ${table} where id<>$2 and campus_key<>$1 and lower(fields->>'city')=lower($3)
     and (split_part(campus_key,'|',1)=$6 or ($7<>'' and split_part(campus_key,'|',5)=$7)) limit 501) p) related`,
   [key,exclude,f.city,f.name,source,normalize(f.name),normalize(f.address||'')]);
  const existing=found.exact_match,candidates:Fields[]=found.registered??[],related=found.related??[];
  if(!found.prior_id&&(candidates.length>500||related.length>500))fail(409,'Too many candidate campuses for safe duplicate review. No changes saved in this batch.');
  const same=(x:Fields)=>normalize(x.city)===normalize(f.city)&&(normalize(x.name)===normalize(f.name)||!!f.address&&normalize(x.address||'')===normalize(f.address));
  const registered=candidates.filter(same);
  const blocked=registered.some(x=>normalize(x.name)===normalize(f.name)&&(!x.campus||!f.campus||normalize(x.campus)===normalize(f.campus))&&(!x.address||!f.address||normalize(x.address)===normalize(f.address)));
  const matches:CampusMatch[]=[];
  for(const row of related){
   const hit=campusMatch(f,row.fields);if(!hit)continue;
   matches.push({...hit,...(!row.archived&&!row.hospital?{id:row.id,revision:row.revision}:{})});
  }
  for(const row of registered){
   const hit=campusMatch(f,row);if(!hit)continue;
   matches.push({...hit,registered:true,review:true,name:p.allows('hospitals','read',row.slug)?row.name:'Restricted registered hospital'});
  }
  return {existing,blocked,matches,review:matches.some(m=>m.review),prior:found.prior_id};
 }
 const insert=async(f:Fields)=>one(`insert into ${table}(fields,campus_key) values($1,$2) returning id`,[f,campusKey(f)]);
 if(op==='preview'||op==='import'){
  requireAction('import');if(scope!==null||!Array.isArray(b.rows)||!b.rows.length||b.rows.length>20)return fail(400,'Import requires full record scope and 1–20 rows per batch.');
  const results=[];
  for(const input of b.rows){
   if(!shape(input))return fail(400,'Invalid row.');
   const f=fields(input.fields),reason=invalid(f);
   if(reason){results.push({error:reason});continue}
   const note=JSON.stringify({campus:campusKey(f),lead:f.lead||'',name:f.name,city:f.city});
   const {existing,blocked,review,matches,prior}=await match(f,'0',note);
   if(prior){results.push({result:'Unchanged',id:prior});continue}
   const info={id:existing?.id,revision:existing?.revision,previous:existing?.fields,review,matches};
   if(blocked||existing&&(existing.archived||existing.hospital)){results.push({...info,error:'Registered, archived or converted campus'});continue}
   if(op==='preview'){
    results.push(info);continue;
   }
   if(input.choice==='link'){
    const target=existing?[existing].find(x=>x.id===input.target):matches.find(m=>m.id&&m.id===input.target);
    if(!target||target.revision!==input.targetRevision||!can('read',target.id)){results.push({...info,error:'Link target changed. Review again.'});continue}
    if(note.length>2000){results.push({error:'Source identity too long to link'});continue}
    await event('Source linked',note);
    const linked=await one(`update ${table} set revision=revision+1,updated_at=now() where id=$1 and revision=$2 and not archived and hospital is null returning id`,[target.id,target.revision]);
    results.push(linked?{result:'Linked',id:linked.id}:{error:'Link target changed. Review again.'});continue;
   }
   if(existing){
    if(input.choice!=='update'||existing.id!==input.id||existing.revision!==input.revision){results.push({...info,error:'Existing or changed campus — review again'});continue}
    const merged={...existing.fields,...f,status:existing.fields.status};
    for(const k of ['next','last','meeting','closure','details','notes','response'])if(existing.fields[k])merged[k]=existing.fields[k];
    if(invalid(merged)){results.push({error:invalid(merged)});continue}
    if(Object.keys(merged).every(k=>merged[k]===existing.fields[k])){results.push({result:'Unchanged'});continue}
    await event('Imported');
    const updated=await one(`update ${table} set fields=$1,revision=revision+1,updated_at=now() where id=$2 and revision=$3 and not archived and hospital is null returning id`,[merged,existing.id,existing.revision]);
    results.push(updated?{result:'Updated'}:{error:'Campus changed. Review again.'});
   }else if(input.id||!['add','distinct'].includes(String(input.choice))||review&&input.choice!=='distinct')results.push({...info,error:'Confirm a distinct campus or link an existing prospect.'});
   else{await event(input.choice==='distinct'?'Imported distinct campus':'Imported');const added=await insert({status:stages[0],...f});results.push({result:'Added',id:added.id})}
  }
  return {results};
 }
 if(op==='create'){
  requireAction('create');const f={status:stages[0],...fields(b.fields)} as Fields;
  const error=invalid(f);if(error)fail(400,error);
  const found=await match(f);if(found.existing||found.blocked)fail(409,'Campus already exists.');
  if(found.review&&b.distinct!==true)fail(409,'Possible duplicate. Confirm a distinct campus.');
  await event('Created');return insert(f);
 }
 const id=idOf(b.id),action=op==='save'?'edit':op==='interaction'?'communicate':op;
 if(!['save','interaction','assign','convert','archive'].includes(op))return fail(400,'Unsupported operation.');
 requireAction(action,id);const old=await get(id,true);
 if(b.revision!==old.revision||op!=='archive'&&(old.archived||old.hospital))fail(409,'Prospect changed or closed. Reopen it.');
 let f:Fields={...old.fields},assigned=old.manager,contact=old.directory_id,hospital=old.hospital,crm=old.crm_id,archived=old.archived;
 if(op==='archive'){archived=!archived;await event(archived?'Archived':'Restored')}
 if(op==='assign'){
  assigned=text(b.employee,36)||null;
  if(assigned&&!await one(`select 1 ${employee} and u.id::text=$1`,[assigned]))fail(403,'Employee unavailable.');
  await event(assigned?'Assigned':'Unassigned');
 }
 if(op==='interaction'){
  const kind=text(b.kind,30),note=text(b.note,2000);
  if(!['Call','Meeting','Email','WhatsApp','Internal note','Follow-up'].includes(kind)||!note)fail(400,'Record an interaction and outcome.');
  if(b.next)f.next=text(b.next,10);
  if(!['Internal note','Follow-up'].includes(kind)){
   f.last=(await one(`select ${today} as day`)).day;
   if(f.status===stages[0])f.status=stages[1];
  }
  await event(kind,note);
 }
 if(op==='save'){
  f={status:stages[0],...fields(b.fields)};const error=invalid(f);if(error)fail(400,error);
  if(campusKey(f)!==old.campus_key){const check=await match(f,id);if(check.existing||check.blocked||check.review&&b.distinct!==true)fail(409,'Existing or similar campus. Review before saving.');}
  if(b.contact!==undefined){
   contact=text(b.contact,36)||null;
   if(!directory||contact&&!await one(`select 1 ${contacts} and d.id::text=$2`,[contactScope,contact]))fail(403,'Contact unavailable.');
  }
  await event(old.fields.status===f.status?'Edited':'Stage changed');
 }
 if(op==='convert'){
  if(!p.allows('hospitals','create'))fail(403,'Hospital registration access required.');
  if(!f.description&&!f.focus)fail(400,'Save a registration description or clinical focus first.');
  if((assigned||contact)&&!p.can('hospitals','edit'))fail(409,'Hospital editing access is needed to attach the manager or contact.');
  if(contact&&!directory)fail(409,'Directory access is required for this linked contact.');
  if(!['Interested','Meeting scheduled','Negotiation'].includes(f.status)||b.confirm!==true)fail(409,'Confirm an interested campus.');
  const found=await match(f,id);if(found.blocked||found.existing||found.review&&b.distinct!==true)fail(409,'Registered or similar campus. Review before conversion.');
  crm=text(b.lead,36)||null;
  const call=(args:Row)=>hospitalDesk(c,a,{page:'hospitals',...args},fail);
  const result=await call({op:'create',lead:crm,leadRevision:b.leadRevision,distinct:b.distinct===true,data:{name:f.name,city:f.city,state:f.state,branch_name:f.campus,group_name:f.group,country:f.country,address:f.address||f.locality,website:f.website,description:f.description||f.focus}});
  if(!('slug' in result)||!result.slug)return fail(409,'Registration unavailable.');hospital=result.slug;
  const attach=async(kind:string,data:Row)=>{
   const version=await one(`select h.version,i.revision,${kind==='manager'?today:'null'} as starts from welmity_admin.hospital_master h join welmity_admin.site_index i on i.hospital=h.slug where h.slug=$1`,[hospital]);
   if(!version) return fail(409,'Registration draft unavailable. No conversion saved.');
   await call({op:kind,site:hospital,...version,data:{starts:version.starts,...data}});
  };
  if(assigned)await attach('manager',{employee:assigned,primary:true});
  if(contact)await attach('contact',{contact,designation:f.person?.slice(0,120)||'Outreach contact',category:'Outreach',responsibilities:'Hospital acquisition correspondence'});
  f.status='Converted';await event('Converted',hospital);
 }
 if(!hospital){const error=invalid(f);if(error)fail(400,error)}
 await c.query(`update ${table} set fields=$2,campus_key=$3,manager=$4,directory_id=$5,archived=$6,hospital=$7,crm_id=$8,revision=revision+1,updated_at=now() where id=$1`,[id,f,campusKey(f),assigned,contact,archived,hospital,crm]);
 return {id,hospital};
}
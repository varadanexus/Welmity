import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {networkAccess} from './network-access-db';
import {employeeProjection} from './employee-projection';
import {orgAllows} from './org-grants';
import {canAccessDirectory} from './contact-directory';
import {page,stages,states,types,scopes,moneyFields,illustrate,type Fields} from './partnership';

type Row=Record<string,unknown>;
type Reject=(status:number,message:string)=>never;
const S='welmity_admin.',table=S+'hospital_partnerships',events=S+'partnership_events',terms=S+'partnership_terms';
export async function partnerships(c:PoolClient,a:Parameters<typeof networkAccess>[1],b:Row,fail:Reject){
 const access=await networkAccess(c,a),op=String(b.op),ids=access.ids(page),sites=access.lookupCeiling('hospitals');
 const can=(k:string,id?:string)=>access.can(page,k,id)&&(a.is_owner||a.permissions.includes(page+'.selected')&&(['read','financial','history'].includes(k)||a.permissions.includes(page+'.write')));
 const check=(k:string,id?:string)=>{if(!can(k,id))fail(403,'Partnership action unavailable.')};
 if(a.qa_account||a.must_change_password)fail(403,'Partnerships unavailable.');check('read');
 const rows=async(sql:string,args:unknown[]=[])=> (await c.query(sql,args)).rows;
 const one=async(sql:string,args:unknown[]=[])=> (await rows(sql,args))[0];
 const str=(x:unknown,max=160)=>x==null?'':typeof x==='string'&&x.length<=max&&!x.includes('\0')?x.trim():fail(400,'Check field length.');
 const id=str(b.id,17),site=str(b.site,100),q=str(b.q,100),offset=Number(b.offset??0);
 if(!Number.isSafeInteger(offset)||offset<0||offset>1000000||id&&!/^\d+$/.test(id))fail(400,'Invalid record or window.');
 const ep=a.is_owner?null:await employeeProjection(c);
 const visible=ep?.restricted?`u.id is not null and ${Number(ep.name??0)>0?'welmity_admin.employee_visible(u.id)':'false'}`:'true';
 const directory=canAccessDirectory(a,'business')&&access.can('directory-business')&&(a.is_owner||a.permissions.includes('directory-business.read'));
 const contacts=directory?access.ids('directory-business'):[];
 const employee=`from ${S}users u where u.active and not u.qa_account and not u.must_change_password and ${visible}`;
 const contact=`from ${S}directory_business_contacts d where d.category='business' and d.status='active' and d.expires_at>now()`;
 const filter=`($1::text[] is null or p.id::text=any($1)) and ($2::text[] is null or h.slug=any($2))`;
 const join=`from ${table} p join ${S}hospital_master h on h.slug=p.hospital_slug join ${S}site_index i on i.hospital=h.slug`;
 const financial=op!=='export'&&can('financial',id||undefined);
 if(financial&&['detail','history','negotiate','communicate','terms','commercial','review','calculate','overview','list','stage'].includes(op))await c.query("select set_config('welmity.partnership_financial','allowed',true)");
 const windowed=(items:Row[])=>({rows:items.slice(0,25),more:items.length>25});
 const number="'WLM-HSP-'||lpad(h.hospital_number::text,greatest(6,length(h.hospital_number::text)),'0')";
 if(op==='lookup'&&b.kind==='hospital'){
  check('create');return {rows:await rows(`select slug id,name||' · '||city||' · '||${number} name from ${S}hospital_master h where ($1::text[] is null or slug=any($1)) and strpos(lower(name||' '||city||' WLM-HSP-'||hospital_number||' '||${number}),lower($2))>0 order by name,slug limit 25`,[sites,q])};
 }
 if(op==='overview'||op==='list'||op==='export'){
  const selection=op==='export'?b.selection:null;
  if(op==='export'){
   check('export');if(!Array.isArray(selection)||!selection.length||selection.length>100)return fail(400,'Select up to 100 records.');
   for(const x of selection)check('export',str(x,17));
  }
  const today=(await one(`select (now() at time zone ${S}site_clock())::date::text today`)).today;
  const base=`with inventory as materialized (select p.id::text id,p.name,p.hospital_slug site,h.name hospital,${number} hospital_id,h.city,h.state,h.specialty_slugs specialties,i.provenance,
    p.details->>'types' types,p.revision,p.stage recorded,case when p.stage='Active' and p.expires<'${today}'::date then 'Expired' else p.stage end stage,
    p.starts::text,p.expires::text,p.follow_up::text,coalesce(p.renewal,p.expires)::text renewal,p.created_at,
    p.stage not in ('Terminated','Expired') and coalesce(p.renewal,p.expires) between '${today}'::date and '${today}'::date+p.warning upcoming,
    p.stage<>'Terminated' and coalesce(p.renewal,p.expires)<'${today}'::date overdue,
    p.stage not in ('Terminated','Expired') and p.follow_up<'${today}'::date late,
    array(select u.display_name ${employee} and u.id=any(p.managers) order by array_position(p.managers,u.id)) managers,
    array(select l.name from ${S}site_links l where l.site=h.slug and l.current_link and l.kind='group' order by l.name limit 20) groups,
    ${financial?`exists(select from (select distinct on (arrangement) state from ${terms} t where t.partnership=p.id order by arrangement,version desc) latest where state in ('Agreed','Awaiting execution'))`:'false'} agreed,
    (coalesce(p.details->>'preparation','')<>'' and coalesce(p.details->>'execution','')<>'' and coalesce(p.details->>'signatories','')<>'') prepared,
    ${financial&&site&&op==='list'?`(select 'V'||t.version||' · '||(t.terms->>'model')||' · '||t.state from ${terms} t where t.partnership=p.id order by t.revision desc limit 1)`:'null::text'} commercial_summary
    ${join} where ${filter} and ($3='' or h.slug=$3) and ($4::text[] is null or p.id::text=any($4))
    union all select null::text,'Hospital status',h.slug,h.name,${number},h.city,h.state,h.specialty_slugs,i.provenance,'',0,i.partnership,
    case i.partnership when 'active' then 'Active' when 'suspended' then 'Suspended' when 'ended' then 'Terminated' when 'none' then 'Non-partner' when 'pending' then 'Pending classification' else 'Unknown' end,
    null,null,null,null,null,false,false,false,array[]::text[],array(select l.name from ${S}site_links l where l.site=h.slug and l.current_link and l.kind='group' limit 20),false,false,null::text
    from ${S}hospital_master h join ${S}site_index i on i.hospital=h.slug where $1::text[] is null and $4::text[] is null and ($2::text[] is null or h.slug=any($2)) and ($3='' or h.slug=$3) and not exists(select from ${table} p where p.hospital_slug=h.slug)), r as materialized (select * from inventory where ${b.all===true?'true':'false'} or provenance='genuine')`;
  const args=[ids,sites,site,selection];
  if(op==='overview')return {rows:await rows(`${base}, metrics as (
   select 'Portfolio' k,'Hospitals' label,count(distinct site) n from r union all
   select 'Lifecycle' k,stage label,count(*) n from r group by stage union all
   select 'Reminders',x.label,count(*) from r cross join lateral (values ('Upcoming renewal',upcoming),('Overdue renewal',overdue),('Overdue follow-up',late),('Terms agreed',agreed),('Relationships',id is not null)) x(label,ok) where ok group by x.label union all
   select 'Acquired',to_char(created_at,'YYYY-MM'),count(*) from r where created_at>=date_trunc('month',now())-interval '11 months' group by 2 union all
   select 'Converted',to_char(e.happened,'YYYY-MM'),count(distinct r.id) from r join ${events} e on e.partnership=r.id::bigint where e.action='activate' and e.happened>=date_trunc('month',now())-interval '11 months' group by 2 union all
   select x.k,x.label,count(*) from r cross join lateral (values ('City',r.city),('State',r.state)) x(k,label) where nullif(x.label,'') is not null group by 1,2 union all
   select 'Group',unnest(groups),count(*) from r group by 2 union all select 'Manager',unnest(managers),count(*) from r group by 2 union all select 'Specialty',unnest(specialties),count(*) from r group by 2)
   select k,label,n::int from (select *,row_number() over(partition by k order by n desc,label) pos from metrics) m where pos<=25 order by k,n desc,label`,args),financial};
  const sort=str(b.sort),order=['name','hospital','stage','city','state','expires','renewal','follow_up','created_at'].includes(sort)?sort:'id::bigint';
  const items=await rows(`${base}, matching as materialized (select * from r where ($5='' or strpos(lower(concat_ws(' ',hospital,city,state,name,types,'WLM-PT-'||id,'WLM-PT-'||lpad(id,greatest(6,length(id)),'0'),hospital_id,regexp_replace(hospital_id,'HSP-0*','HSP-'),array_to_string(managers,' '),array_to_string(groups,' '))),lower($5))>0)
   and ($6='' or stage=$6) and case $7 when 'City' then city=$8 when 'State' then state=$8 when 'Group' then $8=any(groups) when 'Manager' then $8=any(managers) when 'Specialty' then $8=any(specialties) when 'Acquired' then to_char(created_at,'YYYY-MM')=$8 when 'Converted' then exists(select from ${events} e where e.partnership=r.id::bigint and e.action='activate' and to_char(e.happened,'YYYY-MM')=$8) when 'Reminders' then case $8 when 'Upcoming renewal' then upcoming when 'Overdue renewal' then overdue when 'Overdue follow-up' then late when 'Terms agreed' then agreed else id is not null end else true end) select *, (select jsonb_object_agg(stage,n) from (select stage,count(*) n from matching group by stage) counts) lane_counts from matching
   order by ${order} ${b.asc===true?'asc':'desc'} nulls last,hospital,site,id limit ${selection?100:26} offset $9`,[...args,q,str(b.stage),str(b.dimension),str(b.label,250),selection?0:offset]);
  if(selection){await c.query(`insert into ${S}audit(actor_id,module,action,target) values($1,$2,'export',$3)`,[a.id,page,String(items.length)]);return {rows:items}}
  return windowed(items);
 }
 const create=op==='create';
 if(create)check('create');else if(!id)return fail(400,'Select a relationship.');else check('read',id);
 const read=['lookup','detail','history','terms','calculate'].includes(op);
 const p=create?null:await one(`select p.*,p.starts::text,p.expires::text,p.renewal::text,p.follow_up::text,h.name hospital,${number} hospital_id,i.provenance,i.id provider ${join} where ${filter} and p.id=$3 ${read?'':'for update of p'}`,[ids,sites,id]);
 if(!create&&!p)return fail(404,'Relationship unavailable.');
 const slug:string=p?.hospital_slug??site;
 const people=(keys:string[])=>rows(`select u.id,u.display_name name ${employee} and u.id=any($1::uuid[]) order by array_position($1,u.id)`,[keys]);
 const reps=(keys:string[])=>rows(`select d.id,d.name,d.organization${can('communicate',id)?',d.email,d.phone,d.permission,d.method':''} ${contact} and d.id=any($1::uuid[]) and ($2::text[] is null or d.id::text=any($2)) order by array_position($1,d.id)`,[keys,contacts]);
 const links=`from ${S}site_links where site=$1 and current_link`;
 const prior=`select distinct on (arrangement) * from ${terms} where partnership=$1 order by arrangement,version desc`;
 if(op==='lookup'){
  if(b.kind==='manager'){check('assign',id);return {rows:await rows(`select u.id,u.display_name name ${employee} and strpos(lower(u.display_name),lower($1))>0 order by 2 limit 25`,[q])}}
  if(b.kind==='representative'){
   check('assign',id);if(!directory)fail(403,'Directory permission required.');
   return {rows:await rows(`select d.id,d.name||' · '||d.organization name ${contact} and ($1::text[] is null or d.id::text=any($1)) and strpos(lower(d.name||' '||d.organization),lower($2))>0 order by 2 limit 25`,[contacts,q])};
  }
  return fail(400,'Invalid selector.');
 }
 if(op==='detail'){
  const [managers,representatives,orgs,origin,legacy]=await Promise.all([people(p.managers),reps(p.representatives),rows(`select organization id,name,kind ${links} order by name limit 100`,[slug]),
   access.can('hospital-outreach','read')?one(`select id::text from ${S}hospital_prospects where hospital=$1 and ($2::text[] is null or id::text=any($2)) order by id limit 1`,[slug,access.ids('hospital-outreach')]):null,
   financial&&access.can('hospital-commercial','financial')&&access.can('hospital-commercial','read')?rows(`select id,title name,status,kind from ${S}hospital_commercial where hospital_slug=$1 and ($2::text[] is null or id::text=any($2)) order by title limit 50`,[slug,access.ids('hospital-commercial')]):[]]);
  const summary=await one(`select
   ${access.allows('hospitals','file-view',slug)?`(select id from ${S}site_files where provider=$1 and category='Logo' limit 1)`:'null::uuid'} logo_id,
   ${financial?`(select jsonb_agg(jsonb_build_object('revision',revision,'version',version,'state',state,'model',terms->>'model','scope',terms->>'applies','legal',terms->>'legal','ethics',terms->>'ethics','taxReview',terms->>'taxReview') order by revision desc) from (select * from (${prior.replace('$1','$2')}) x order by revision desc limit 20) y)`:'null::jsonb'} versions,
   ${can('history',id)?`(select detail->>'kind' from ${events} where partnership=$2 and action='negotiate' order by revision desc limit 1)`:'null::text'} negotiation
   where $1::uuid is not null and $2::bigint is not null`,[p.provider,id]);
  delete p.provider;
  return {item:{...p,...summary,managers,representatives,orgs,origin:origin?.id,legacy,directory,completeManagers:managers.length===p.managers.length,completeReps:representatives.length===p.representatives.length}};
 }
 if(op==='history'||op==='terms'){
  check(op==='terms'?'financial':'history',id);
  const title=['memberships','designations','positions'].every(k=>orgAllows(a,k));
  const who=`case when ${visible} then u.display_name end employee,case when ${visible} then ${title?`${S}site_event_title(e.actor,e.happened)`:'null::text'} end designation,e.happened,e.action,e.revision`;
  const actors=`left join ${S}users u on u.id=e.actor`;
  const historical=can('history',id);
  const latest=`not exists(select from ${terms} n where n.partnership=t.partnership and n.arrangement=t.arrangement and n.version>t.version)`;
  if(op==='terms')return windowed(await rows(`select ${who},t.arrangement,t.version,t.state,t.terms,old.terms previous,old.state as before,${latest} latest
   from ${terms} t join ${events} e using(partnership,revision) ${actors} left join ${terms} old on $3 and old.partnership=t.partnership and old.arrangement=t.arrangement and old.version=t.version-1 where t.partnership=$1 and ($3 or ${latest}) order by t.revision desc limit 26 offset $2`,[id,offset,historical]));
  const projected=(alias:string)=>`(${alias}.snapshot-'managers'-'representatives')||jsonb_build_object('managers',array(select u.display_name ${employee} and u.id::text in (select jsonb_array_elements_text(${alias}.snapshot->'managers')) order by array_position(array(select jsonb_array_elements_text(${alias}.snapshot->'managers')),u.id::text)))`;
  return windowed(await rows(`select ${who},case when e.action='negotiate' then count(*) filter(where e.action='negotiate') over(order by e.revision) end round_no,
    ${financial?`(select 'V'||t.version||' · '||(t.terms->>'model')||' · '||t.state from ${terms} t where t.partnership=e.partnership and t.revision::text=e.detail->>'versionRef' and (${historical?'true':latest}))`:'null::text'} linked_version,e.detail-'versionRef' detail,${projected('e')} as snapshot,${projected('old')} as previous
   from ${events} e ${actors} left join ${events} old on old.partnership=e.partnership and old.revision=e.revision-1 where e.partnership=$1 and ($2='' or e.action=$2) and ($3 or e.action not in ('commercial','review')) order by e.revision desc limit 26 offset $4`,[id,str(b.kind),financial,offset]));
 }
 const f=(b.fields&&typeof b.fields==='object'?b.fields:{}) as Row;
 const get=(k:string,n=160)=>str(f[k],n);
 const pick=(keys:string[])=>Object.fromEntries(keys.map(k=>[k,get(k,1500)])) as Fields;
 const requireText=(k:string)=>get(k)||fail(400,`Provide ${k}.`);
 const date=(k:string)=>{const v=get(k);if(!v)return null;const d=new Date(v);if(!/^\d{4}-\d\d-\d\d$/.test(v)||!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v||v<'1900-01-01')fail(400,'Invalid date.');return v};
 const uuid=(v:unknown)=>typeof v==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(v)?v:fail(400,'Select a valid entry.');
 const calculate=(values:Fields,v:string,currency:string)=>{try{return illustrate(values,v,currency)}catch(e){return fail(400,(e as Error).message)}};
 if(op==='calculate'){
  check('financial',id);check('calculate',id);
  const selected=await one(`select version,terms,state from ${terms} t where partnership=$1 and revision=$2 and ($3 or not exists(select from ${terms} n where n.partnership=t.partnership and n.arrangement=t.arrangement and n.version>t.version))`,[id,Number(b.revision),can('history',id)]);
  if(!selected)return fail(404,'Select a commercial version.');
  return {lines:calculate(selected.terms,get('amount'),get('currency'))};
 }
 if(!['create','edit','stage','assign','negotiate','communicate','renew','commercial','review'].includes(op))return fail(400,'Invalid operation.');
 const stage=get('stage'),action=op==='stage'?stage==='Terminated'?'terminate':stage==='Suspended'?'suspend':'edit':op;
 check(action,id||undefined);
 if(p&&(p.revision!==b.revision||p.stage==='Terminated'))return fail(409,'Terminated or changed record. Reopen before continuing.');
 const today=(await one(`select (now() at time zone ${S}site_clock())::date::text today`)).today;
 const next=p??{hospital_slug:slug,details:{},stage:'Discussion'};
 let detail:Row={},append:unknown[]|undefined;
 if(create||op==='edit'){
  if(create&&!await one(`select 1 from ${S}hospital_master where slug=$1 and ($2::text[] is null or slug=any($2))`,[slug,sites]))return fail(400,'Select an available hospital.');
  next.name=requireText('scope');const chosen=requireText('types').split(',');
  if(chosen.some(t=>!types.includes(t)))fail(400,'Select partnership types.');
  const org=get('organization');if(org&&!await one(`select 1 ${links} and organization=$2`,[slug,uuid(org)]))fail(400,'Select a linked organization.');
  if(create&&!stages.slice(0,3).includes(stage))fail(400,'Select an initial stage.');
  if(create)next.stage=stage;
  next.details={...next.details,...pick(['types','custom','notes','preparation','execution','signatories','organization'])};
  if(await one(`select 1 from ${table} where hospital_slug=$1 and lower(name)=lower($2) and stage not in ('Expired','Terminated') and id<>$3`,[slug,next.name,id||'0']))fail(409,'This scope is unavailable. Choose a distinct contractual scope.');
 }else if(op==='assign'){
  const manager=b.kind==='manager';const keys=Array.isArray(b.keys)&&b.keys.length<=20?Array.from(new Set(b.keys.map(uuid))):fail(400,'Choose up to 20 assignments.');
  const previous=manager?await people(p.managers):await reps(p.representatives),selected=manager?await people(keys):await reps(keys);
  if(!manager&&!directory||selected.length!==keys.length||previous.length!==(manager?p.managers:p.representatives).length)fail(403,'Assignment not available.');
  detail={assignment:manager?'Managers':'Representatives',previous:previous.length,current:selected.length,reason:requireText('reason')};
  if(manager)next.managers=keys;else next.representatives=keys;
 }else if(op==='renew'){
  const warning=Number(requireText('warning'));if(!Number.isInteger(warning)||warning<0||warning>730)fail(400,'Use 0–730 warning days.');
  next.warning=warning;next.renewal=date('renewal');next.details.renewalRequirements=get('renewalRequirements',1500);
  if(!['Active','Expired','Suspended'].includes(p.stage)){
   next.starts=date('starts');next.expires=date('expires');if(next.starts&&next.expires&&next.starts>next.expires)fail(400,'Check proposed dates.');
  }
 }else if(op==='stage'){
  const effective=date('effective');if(!effective||effective>today)fail(400,'Specify a current or historical transition date.');
  if(!stages.includes(stage)||stage===p.stage||stage==='Active'||stage==='Suspended'&&p.stage!=='Active'||stage==='Expired'&&(!p.expires||p.expires>=today)||['Active','Suspended','Expired'].includes(p.stage)&&!['Expired','Suspended','Terminated'].includes(stage))fail(400,'Transition unavailable. Activation requires contractual execution.');
  if(stage==='Agreement execution pending'){
   check('financial',id);if(!p.details.preparation||!p.details.signatories||!p.details.execution||!await one(`select 1 from (${prior}) t where state='Awaiting execution'`,[id]))fail(400,'Complete preparation, signatories, execution requirements and reviewed terms first.');
  }
  detail={effective,reason:requireText('reason'),reference:requireText('reference')};next.stage=stage;
 }else if(op==='negotiate'||op==='communicate'){
  const kind=requireText('kind');if(!(op==='negotiate'?['Initial proposal','Counteroffer','Revision','Internal review','Rejected','Agreed in principle']:['Call','Meeting','Email','WhatsApp','Follow-up']).includes(kind))fail(400,'Select activity.');
  const ref=get('versionRef');
  if(ref){check('financial',id);if(!await one(`select 1 from ${terms} t where partnership=$1 and revision::text=$2 and not exists(select from ${terms} n where n.partnership=t.partnership and n.arrangement=t.arrangement and n.version>t.version)`,[id,ref]))fail(409,'Choose a current version.');}
  next.follow_up=date('follow_up');detail={kind,versionRef:ref,response:get('response',800),summary:requireText('summary'),review:get('review'),reference:get('reference'),responsible:get('responsible'),representative:get('representative'),reason:kind==='Rejected'?requireText('reason'):get('reason')};
 }else{
  check('financial',id);
  const arrangement=b.arrangement?uuid(b.arrangement):randomUUID();
  const last=await one(`select * from ${terms} where partnership=$1 and arrangement=$2 order by version desc limit 1`,[id,arrangement]);
  if((last?.version??0)!==b.version||b.arrangement&&!last||last?.state==='Terminated')fail(409,'Reopen the latest commercial version.');
  const state=requireText('state'),review=op==='review';
  if(!states.includes(state)||review&&(!last||!['Agreed','Awaiting execution','Rejected'].includes(state))||!review&&['Agreed','Awaiting execution'].includes(state)||state==='Awaiting execution'&&last?.state!=='Agreed')fail(400,'Review the proposal before agreement and agree it before execution preparation.');
  if(last&&['Agreed','Awaiting execution'].includes(last.state)&&!review)fail(409,'A reviewer must withdraw agreed terms before replacement.');
  const values:Fields=review?{...last.terms,...pick(['reviewNote','legal','ethics','taxReview'])}:{...pick(moneyFields),legal:'Pending',ethics:'Pending',taxReview:'Pending'};
  if(state==='Rejected'&&!values.reviewNote)fail(400,'Explain rejection.');
  if(state==='Awaiting execution'&&(!values.reviewNote||[values.legal,values.ethics,values.taxReview].some(x=>x!=='Cleared')))fail(400,'Record legal, professional ethics and tax clearance and review reference.');
  if(!review){
   date('starts');date('expires');if(!values.starts||values.expires&&values.starts>values.expires)fail(400,'Check effective period.');
   if(!scopes.includes(values.scope)||!values.applies||!/^\d{1,3}$/.test(values.priority))fail(400,'Specify scope, applicability and precedence (0–999).');
   if(values.scope==='Campus')values.applies=p.hospital;
   if(['Group','Legal entity'].includes(values.scope)){
    const org=await one(`select name ${links} and organization=$2 and kind=$3`,[slug,p.details.organization||null,values.scope==='Group'?'group':'legal_entity']);
    if(!org)fail(400,'Link the corresponding organization first.');values.applies=org.name;values.organization=p.details.organization;
   }
   calculate(values,'0',values.currency);
  }
  const commercial=last?.commercial??(b.commercial?uuid(b.commercial):null);
  if(commercial&&(!access.can('hospital-commercial','read',commercial)||!access.can('hospital-commercial','financial',commercial)||!await one(`select 1 from ${S}hospital_commercial where id=$1 and hospital_slug=$2`,[commercial,slug])))fail(403,'Commercial reference unavailable.');
  if(!['Terminated','Rejected'].includes(state)){
   // Serialize competing relationships, including shared group / legal scopes.
   await c.query('select pg_advisory_xact_lock(784392637)');
   const conflict=await one(`with latest as (select distinct on (t.partnership,t.arrangement) t.*,p.hospital_slug from ${terms} t join ${table} p on p.id=t.partnership where p.stage not in ('Expired','Terminated') and (p.hospital_slug=$1 or t.terms->>'organization'=$2) order by t.partnership,t.arrangement,t.version desc)
    select partnership::text id,hospital_slug,version,terms->>'model' model,terms->>'scope' scope,terms->>'applies' applies,terms->>'starts' starts,terms->>'expires' expires,terms->>'priority' priority from latest where arrangement<>$3 and state not in ('Terminated','Rejected') and terms->>'starts'<=$4 and coalesce(nullif(terms->>'expires',''),'9999-12-31')>=$5 and
    ((terms->>'priority')::int=$6 or case when (terms->>'priority')::int<$6 then $7='' else coalesce(terms->>'override','')='' end or (terms->>'scope'=$8 and lower(trim(terms->>'applies'))=lower(trim($9)))) limit 1`,[slug,values.organization||null,arrangement,values.expires||'9999-12-31',values.starts,Number(values.priority),values.override,values.scope,values.applies]);
   if(conflict){
    const visibleConflict=can('read',conflict.id)&&can('financial',conflict.id)&&
     (conflict.id===id||await one(`select 1 ${join} where ${filter} and p.id=$3`,[ids,sites,conflict.id]));
    const description=visibleConflict?` WLM-PT-${conflict.id.padStart(6,'0')} · V${conflict.version} ${conflict.model} · ${conflict.scope}: ${conflict.applies} · ${conflict.starts} to ${conflict.expires||'open end'} · precedence ${conflict.priority}.`:'';
    fail(409,`Overlapping scope or precedence.${description} Amend the existing arrangement or choose non-overlapping dates. A different fee model alone does not create a distinct scope.`);
   }
  }
  append=[arrangement,(last?.version??0)+1,commercial,state,values];
 }
 await c.query(`select set_config('welmity.partnership_action',$1,true),set_config('welmity.partnership_event',$2,true)`,[action,JSON.stringify(detail)]);
 const saved=create?await one(`insert into ${table}(hospital_slug,name,stage,details) values($1,$2,$3,$4) returning id::text,revision`,[slug,next.name,next.stage,next.details]):
  await one(`update ${table} set name=$2,stage=$3,details=$4,managers=$5,representatives=$6,starts=$7,expires=$8,follow_up=$9,renewal=$10,warning=$11,revision=revision+1,updated_at=now() where id=$1 and revision=$12 returning id::text,revision`,[id,next.name,next.stage,next.details,next.managers,next.representatives,next.starts,next.expires,next.follow_up,next.renewal,next.warning,b.revision]);
 if(!saved)return fail(409,'Reopen the changed record.');
 const commercialVersion=append?await one(`insert into ${terms}(partnership,revision,arrangement,version,commercial,state,terms) values($1,$2,$3,$4,$5,$6,$7) returning version,state,terms->>'model' model`,[id,saved.revision,...append]):undefined;
 return {...saved,commercialVersion};
}

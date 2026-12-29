import 'server-only';
import {createHash} from 'node:crypto';
import {manifest,type BulkRow} from '../clinical-bulk';
import type {PoolClient} from 'pg';
import {citations,fields,type Copy,type Credit,type State,type Card,type Entry} from '../clinical';
import {clinicalDigest,inventory,type Source} from '../server/clinical-source';
import {allowedPage} from './page-policy';
import {effectiveGrants} from './staff-access-db';

type Data={status:State;source:string;category:string;copy:Copy;credit:Credit;revision:string;author:string;reviewer:string;
 information?:'original'|'edited';managed?:boolean;document?:string;proof?:string;verifiedFor?:string;approved?:string;signedBy?:string;reviewedOn?:string;expires?:string;publishedOn?:string};
type Row={path:string;version:number;data:Data};
type Actor={id:string;permissions:string[];is_owner:boolean};
type Failure=(code:number,message:string)=>never;
const prefix='clinical-editorial.';
const rights=['write','assign','review','approve','publish','withdraw','archive'];
const blank:Credit={author:'',reviewer:'',speciality:'',qualification:''};
function invalidate(d:Data){
 delete d.information;
 delete d.document;delete d.proof;delete d.verifiedFor;delete d.approved;delete d.signedBy;delete d.reviewedOn;delete d.expires;
 d.status='Draft';
}
function permitted(d:Data,s:Source,a:Actor,has:(k:string)=>boolean){
 const list:string[]=[];
 const stage=d.status,active=!['Archived','Suspended','Withdrawn'].includes(stage);
 if(s.urgent&&!a.is_owner)return has('review')?['note']:[];
 if(has('archive')&&stage!=='Archived'&&stage!=='Suspended')list.push('archive');
 if(has('withdraw')&&stage!=='Archived'&&stage!=='Suspended')list.push('suspend');
 if(has('withdraw')&&stage==='Published')list.push('withdraw');
 if(!active){
  if(has(stage==='Archived'?'archive':'withdraw'))list.push('reopen');
  return list;
 }
 if(has('write')||has('review'))list.push('note');
 if(a.is_owner&&s.source&&s.source===d.source&&stage!=='Published'&&
    [d.copy.title,d.copy.summary,d.copy.body].every(t=>t.trim()))list.push('inform');
 if(s.urgent){if(s.source&&d.source!==s.source)list.push('reconcile');return list}
 if(has('assign'))list.push('category','assign');
 if(!s.source||s.urgent)return list;
 if(d.source!==s.source){if(has('write'))list.push('reconcile');return list}
 if(has('write'))list.push('edit');
 if(['Draft','Corrections Required','Expired'].includes(stage)&&has('write'))list.push('submit');
 if(a.id===d.reviewer&&has('review')){
  if(stage==='Awaiting Review')list.push('start');
  if(stage==='Under Review'){
   list.push('correct');
   if(has('approve')&&d.verifiedFor===d.revision)list.push('approve');
  }
 }
 if(a.is_owner&&['Awaiting Review','Under Review'].includes(stage))list.push('verify');
 if(stage==='Approved'&&has('publish'))list.push('publish');
 return list;
}

export async function clinicalAction(c:PoolClient,a:Actor,b:Record<string,unknown>,fail:Failure,log:(action:string,path:string)=>Promise<void>){
 const request=typeof b.op==='string'?b.op:'';
 const batch=request.startsWith('bulk-'),op=batch?request.slice(5):request;
 if(op==='inform'&&!a.is_owner)return fail(403,'Owner publication only.');
 if(batch&&(!Array.isArray(b.items)||!['inform','readiness','prepare','assign','category','submit','start','verify','approve','publish'].includes(op)))fail(400,'Invalid clinical batch.');
 const has=(k:string)=>a.is_owner||a.permissions.includes(prefix+k);
 const text=(x:unknown,max:number,required=true)=>{
  if(typeof x!=='string'||x.length>max||x.includes('\0')||required&&!x.trim())return fail(400,'Complete the required fields within the displayed limits.');
  return x.trim();
 };
 if(op==='history'){
  const path=text(b.path,240),before=b.before==null?2147483647:Number(b.before);
  if(!Number.isSafeInteger(before)||before<1||before>2147483647)fail(400,'Invalid history cursor.');
  return (await c.query(`select h.version,h.occurred,h.operation,h.note,coalesce(u.display_name,'System') actor,
    snapshot->'copy' copy,snapshot->>'revision' revision,snapshot->>'status' status from welmity_admin.clinical_history h
    left join welmity_admin.users u on u.id=h.actor where path=$1 and h.version<$2 order by version desc limit 10`,[path,before])).rows;
 }
 const read=op==='list'||op==='open'||batch&&op==='readiness';
 const selected=(batch||op==='assign'||op==='category')&&Array.isArray(b.items)?b.items:[b];
 const limit=batch?130:25;
 if(!selected.length||selected.length>limit)fail(400,`Select 1–${limit} resources.`);
 const targets=new Map<string,Record<string,unknown>>();
 if(op!=='list')for(const value of selected){
  if(!value||typeof value!=='object')fail(400,'Invalid selection.');
  const path=text(value.path,240);if(targets.has(path))fail(400,'Repeated resource.');targets.set(path,value);
 }
 const paths=[...targets.keys()].sort();
 // Match the CMS public projection; never read unpublished guide copy. Acquire source locks before register locks.
 const catalog=await c.query(`select slug,name,category,icon,description,questions from public.welmity_care_guides
   where published and ($1::boolean or slug=any($2::text[])) order by slug ${read?'':'for share'}`,[op==='list',paths.filter(p=>p.startsWith('/treatments/')).map(p=>p.slice(12))]);
 const all=inventory(catalog.rows);
 const rows=(await c.query<Row>(`select path,version,data from welmity_admin.clinical_register where $1::boolean or path=any($2::text[]) order by path ${read?'':'for update'}`,[op==='list',paths])).rows;
 const saved=new Map(rows.map(row=>[row.path,row]));
 for(const {path,data} of rows)if(!all.has(path))all.set(path,{path,copy:data.copy,source:'',category:data.category,urgent:false,restricted:false,match:'Removed'});
 const today=new Date().toISOString().slice(0,10);
 const staff=(batch&&op!=='inform'||has('assign')&&op==='list'||['assign','submit','verify','approve','publish'].includes(op))?
  (await c.query<Actor&{name:string}>(`select u.id,u.display_name as name,r.is_owner,${effectiveGrants} as permissions
   from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.active and not u.qa_account and not u.must_change_password order by u.display_name`)).rows:[];
 const people=staff.filter(u=>u.is_owner||allowedPage(u,'website/clinical-editorial')&&u.permissions.includes(prefix+'read'));
 const report:BulkRow[]=[],changes:Row[]=[];
 const proofs=new Set(rows.flatMap(({data})=>data.proof?[data.proof]:[]));
 if(batch&&op==='verify'){
  if(!a.is_owner)return fail(403,'Owner verification required.');
  if(typeof b.proof!=='string'||!/^[a-f0-9]{64}$/.test(b.proof))return fail(400,'Invalid signed file digest.');
  proofs.add(b.proof);
 }
 const documents=batch&&['verify','approve','publish'].includes(op)&&proofs.size?(await c.query<{id:string;sha256:string}>(
  `select id,sha256 from welmity_admin.drive_document_registry where status='ready' and sha256=any($1::text[]) order by id ${read?'':'for share'}`,[[...proofs]])).rows:[];
 const cards:Card[]=[];
 for(const path of op==='list'?all.keys():paths){
  const s=all.get(path);if(!s)return fail(404,'Resource not registered.');
  const stored=saved.get(path),version=stored?.version??0;
  const d:Data=stored?.data??{status:'Draft',source:s.source,copy:s.copy,category:s.category,author:'',reviewer:'',credit:{...blank},revision:clinicalDigest(s,s.copy,blank)};
  const current=clinicalDigest(s,d.copy,d.credit);
  const stale=d.source!==s.source||current!==d.revision;
  if(stale&&!['Archived','Withdrawn','Suspended'].includes(d.status)){invalidate(d);d.source=''}
  if(!d.information&&['Approved','Published'].includes(d.status)&&(!d.expires||d.expires<=today))d.status='Expired';
  const card:Card={path,title:d.copy.title,source:s.source,version,status:d.status,category:d.category,urgent:s.urgent,match:stale&&s.source?'Reconcile':s.match,
   expires:d.expires??'',author:d.author,reviewer:d.reviewer};
  if(op==='list'){cards.push(card);continue}
  const allowed=permitted(d,s,a,has);
  if(op==='open')return {...card,allowed,copy:d.copy,credit:d.credit,baseline:s.copy,restricted:s.restricted,revision:current,
   verified:!!current&&d.verifiedFor===current,reviewedOn:d.reviewedOn??'',publishedOn:d.publishedOn??''} satisfies Entry;
  if(batch){
   const author=people.find(p=>p.id===d.author),reviewer=people.find(p=>p.id===d.reviewer);
   const refs=citations(d.copy.sources),requirements:string[]=[];
   const blocked=stale||!current||s.urgent&&!allowed.includes('inform')||['Archived','Suspended','Withdrawn','Published'].includes(d.status);
   if(blocked)requirements.push(s.urgent?'Emergency only':stale?'Reconcile source':!current?'Source unavailable':d.status);
   if(!author||!reviewer||author.name!==d.credit.author||reviewer.name!==d.credit.reviewer||
      !reviewer.is_owner&&!reviewer.permissions.includes(prefix+'review')||!d.credit.qualification.trim()||!d.credit.speciality.trim())requirements.push('Assign active author and qualified reviewer with speciality');
   for(const k of Object.keys(fields) as (keyof Copy)[])if(!d.copy[k]?.trim())requirements.push(fields[k]);
   if(!refs.length||refs.some(r=>!r))requirements.push('Named HTTPS references required');
   const complete=!requirements.length;
   const verified=!!d.document&&!!d.proof&&d.verifiedFor===current&&(read||documents.some(doc=>doc.id===d.document&&doc.sha256===d.proof));
   const approved=verified&&d.approved===current&&d.signedBy===d.reviewer&&!!d.expires&&d.expires>today&&!!d.reviewedOn&&d.reviewedOn<=today;
   const actions=blocked?[]:allowed.filter(k=>['assign','category'].includes(k)||complete&&(
    ['submit','start'].includes(k)||k==='verify'&&!verified||k==='approve'&&verified||k==='publish'&&approved));
   if(!blocked&&allowed.includes('inform'))actions.push('inform');
   if(!blocked&&allowed.includes('edit')&&['Draft','Corrections Required','Expired'].includes(d.status))actions.push('prepare');
   if(!blocked){
    if(['Draft','Corrections Required','Expired'].includes(d.status))requirements.push('Submit for review');
    if(d.status==='Awaiting Review')requirements.push('Assigned reviewer must begin review');
    if(!verified)requirements.push('Owner must verify signed evidence');
    if(!approved)requirements.push('Assigned reviewer approval and future expiry required');
    if(!d.publishedOn)requirements.push('Confirm original publication date at release');
   }
   report.push({...card,revision:current,credit:d.credit,copy:d.copy,verified,actions,requirements,blocked,publishedOn:d.publishedOn??''});
   if(read)continue;
   if(!actions.includes(op))return fail(409,path+': not ready for this action or assignment. Refresh readiness.');
  }
  if(!batch&&!allowed.includes(op))fail(403,'Action unavailable for this role, assignment or state.');
  const target=targets.get(path)!;
  if(version!==target.version||!batch&&s.source!==target.source)fail(409,'Resource changed. Refresh before continuing.');
  const note=text(b.note??'',1200,['correct','withdraw','suspend','archive','note','reopen','reconcile'].includes(op));
  if(op==='inform'){
   if(stale||!current||b.attest!==true||!batch&&b.revision!==current)return fail(409,'Confirm the current saved revision.');
   const original=s.urgent||(['title','summary','body'] as const).every(k=>s.copy[k]===d.copy[k]);
   invalidate(d);
   d.information=original?'original':'edited';d.status='Published';d.managed=true;
  }
  const author=people.find(p=>p.id===(op==='assign'&&(!batch||b.author)?b.author:d.author));
  const reviewer=people.find(p=>p.id===(op==='assign'?b.reviewer:d.reviewer));
  if(['assign','submit','verify','approve','publish'].includes(op)){
   if(!author||!reviewer||!reviewer.is_owner&&!reviewer.permissions.includes(prefix+'review'))return fail(409,'Choose active editorial staff and a qualified review assignee.');
   if(op!=='assign'&&(author.name!==d.credit.author||reviewer.name!==d.credit.reviewer))fail(409,'Attribution changed. Reassign and repeat review.');
  }
  if(op==='category')d.category=text(b.category,80);
  if(op==='assign'){
   d.author=author!.id;d.reviewer=reviewer!.id;
   d.credit={author:author!.name,reviewer:reviewer!.name,speciality:text(b.speciality,120),qualification:text(b.qualification,180)};
   invalidate(d);
  }
  if(op==='edit'||op==='reconcile'){
   if(op==='reconcile')d.copy=s.copy;
   else{
    if(stale)fail(409,'Reconcile the authoritative source first.');
    const copy=b.copy as Copy;if(!copy||typeof copy!=='object')fail(400,'No draft supplied.');
    const limits={title:160,summary:480,body:10000,sources:3000,scope:500,disclosure:500};
    const next={...d.copy};for(const k of Object.keys(fields) as (keyof Copy)[])next[k]=text(copy[k],limits[k],k==='title');
    if(clinicalDigest(s,next,d.credit)===current)fail(409,'No clinical changes.');
    d.copy=next;
   }
   d.source=s.source;invalidate(d);
  }
  if(batch&&op==='prepare'){
   const next={...d.copy};
   for(const key of ['scope','disclosure','sources'] as const){
    if(!next[key].trim()&&b[key])next[key]=text(b[key],key==='sources'?3000:500);
   }
   if(next.sources&&citations(next.sources).some(r=>!r))fail(400,'Invalid references.');
   if(clinicalDigest(s,next,d.credit)===current)fail(409,path+': no missing fields to fill.');
   d.copy=next;invalidate(d);
  }
  if(op==='submit'){

   const refs=citations(d.copy.sources);
   if(!current||!Object.values(d.copy).every(v=>v.trim())||!refs.length||refs.some(r=>!r)||!Object.values(d.credit).every(v=>v.trim()))fail(400,'Complete credits, scope, disclosures and named HTTPS references.');
   invalidate(d);d.status='Awaiting Review';
  }
  if(op==='start')d.status='Under Review';
  if(op==='correct'){invalidate(d);d.status='Corrections Required'}
  if(['verify','approve','publish'].includes(op)){
   if(!current||!batch&&b.revision!==current||b.attest!==true||stale)fail(409,'Confirm the exact current revision.');
   if(op==='verify'){
    const proof=text(b.proof,64);
    if(!/^[a-f0-9]{64}$/.test(proof))fail(400,'Invalid evidence digest.');
    const evidence=batch?{rows:documents.filter(doc=>doc.sha256===proof)}:await c.query(`select id,version_no from welmity_admin.drive_document_registry where status='ready' and sha256=$1 limit 2 for share`,[proof]);
    if(evidence.rows.length!==1)fail(409,'Signed evidence must match one current ready document.');
    d.document=evidence.rows[0].id;d.proof=proof;d.verifiedFor=current;
   }else if(!d.document||!d.proof||d.verifiedFor!==current)fail(409,'Competence evidence missing.');
   if(op==='approve'){
    const expires=text(batch?target.expires:b.expires,10),date=Date.parse(expires);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(expires)||!Number.isFinite(date)||!new Date(date).toISOString().startsWith(expires)||expires<=today)fail(400,'Select a future expiry date (UTC).');
    d.approved=current;d.signedBy=a.id;d.reviewedOn=today;d.expires=expires;d.status='Approved';
   }
   if(op==='publish'){
    if(d.approved!==current||d.signedBy!==d.reviewer||!d.expires||d.expires<=today)fail(409,'Review required.');
    const first=text(batch?target.publishedOn:b.publishedOn,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(first)||!Number.isFinite(Date.parse(first))||!new Date(first).toISOString().startsWith(first)||first>today||d.publishedOn&&first!==d.publishedOn)fail(400,'Confirm the genuine original publication date.');
    d.status='Published';d.managed=true;d.publishedOn=first;
   }
  }
  if(['withdraw','archive','suspend','reopen'].includes(op)){
   invalidate(d);d.managed=true;
   d.status=op==='archive'?'Archived':op==='suspend'?'Suspended':op==='withdraw'?'Withdrawn':'Draft';
  }
  if(d.source===s.source)d.revision=clinicalDigest(s,d.copy,d.credit);
  if(batch){changes.push({path,version:version+1,data:d});continue}
  if(version)await c.query('update welmity_admin.clinical_register set data=$2,version=version+1 where path=$1',[path,d]);
  else await c.query('insert into welmity_admin.clinical_register(path,version,data) values($1,1,$2)',[path,d]);
  await c.query('insert into welmity_admin.clinical_history(path,version,actor,operation,note,snapshot) values($1,$2,$3,$4,$5,$6)',[path,version+1,a.id,op,note,d]);
  await log('clinical_'+op,path);
 }
 if(batch){
  if(read)return report;
  const digest=createHash('sha256').update(manifest(report)).digest('hex');
  if(b.attest!==true||b.manifest!==digest||b.actor!==a.id||b.confirm!==request)return fail(409,'Selection, actor or revisions changed. Review again.');
  // Locked versions were checked above. Preserve per-row triggers without hundreds of remote round trips.
  const result=await c.query(`with input as (
    select * from jsonb_to_recordset($1::jsonb) as i(path text,version int,data jsonb)
   ), saved as (
    insert into welmity_admin.clinical_register as r(path,version,data)
    select path,version,data from input order by path
    on conflict(path) do update set version=excluded.version,data=excluded.data where r.version=excluded.version-1
    returning path,version,data
   ), history as (
    insert into welmity_admin.clinical_history(path,version,actor,operation,note,snapshot)
    select path,version,$2,$3,$4,data from saved returning path
   ) insert into welmity_admin.audit(actor_id,action,module,target)
    select $2,$5,'clinical-editorial',path from history`,[JSON.stringify(changes),a.id,request,'Manifest SHA-256: '+digest,'clinical_'+op]);
  if(result.rowCount!==paths.length)fail(409,'Register changed. Refresh readiness.');
  return {processed:changes.length};
 }
 return op==='list'?{rows:cards,owner:a.is_owner,me:a.id,rights:rights.filter(has),people:people.map(({id,name})=>({id,name}))}:{ok:true};
}
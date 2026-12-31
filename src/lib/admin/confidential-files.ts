import {sendPart,readPart} from './drive-ranges';
import type {PoolClient} from 'pg';
import {emsPolicy} from './ems-access-db';
import {classifications,fileCategories} from './agreements';
import {hospitalDriveIds,pilotToken} from './drive-documents';
import {parseUpload,sha,transfer} from './confidential-drive';

type Actor=Parameters<typeof emsPolicy>[1];
type Run=<T>(work:(c:PoolClient,a:Actor)=>Promise<T>)=>Promise<T>;
type Fail=(status:number,message:string)=>never;
const D='hospital-documents',A='hospital-agreements',P='hospital-partnerships';
export async function confidentialFiles(b:Record<string,unknown>,run:Run,fail:Fail){
 const op=String(b.op),create=op==='upload',write=create||op==='replace';
 if(!['upload','replace','preview','download'].includes(op))return fail(400,'Unknown operation.');
 const key=(x:unknown)=>typeof x==='string'&&/^[1-9]\d{0,16}$/.test(x)?x:fail(400,'Select a valid record.');
 const text=(x:unknown,n=160)=>typeof x==='string'&&x.trim()&&x.length<=n&&!/[\u0000-\u001f]|https?:|www\./i.test(x)?x.trim():fail(400,'Check required fields, lengths and remove links.');
 const id=create?undefined:key(b.id),file=write?parseUpload(b,fail):null;
 if(!write&&(!Number.isSafeInteger(b.version)||Number(b.version)<1||Number(b.version)>2147483647))return fail(400,'Select a valid version.');
 const title=create?text(b.title):'',description=create&&b.description?text(b.description,1200):'',until=create&&b.retain_until?text(b.retain_until,10):null;
 if(until&&(!/^\d{4}-\d\d-\d\d$/.test(until)||until<'1900-01-01'||!Number.isFinite(Date.parse(until))||new Date(until).toISOString().slice(0,10)!==until))return fail(400,'Invalid retention date.');
 const denied=()=>fail(403,'Access unavailable.');
 let principal='';
 async function phase(ids?:string[],verified?:string){return run(async(c,a)=>{
  if(a.qa_account||a.must_change_password||principal&&principal!==a.id)return denied();
  principal=a.id;
  const policy=await emsPolicy(c,a),allowed=(k:string)=>policy.allows(D,k,id)&&(a.is_owner||a.permissions.includes(D+'.selected')&&a.permissions.includes(D+'.'+k));
  if(!policy.allows(D,'read',id)||!allowed(op)||write&&!a.is_owner&&!a.permissions.includes(D+'.write')||create&&policy.ids(D)!==null)return denied();
  const one=async(sql:string,args:unknown[]=[]) => (await c.query(sql,args)).rows[0];
  await one(`select set_config('welmity.agreement_access','allowed',true),set_config('welmity.agreement_action',$1,true),set_config('welmity.agreement_digest',$2,true)`,[create?'register':write?'fingerprint':'',file?.hash??'']);
  const doc=create?null:await one(`select id::text,revision,archived,legal_hold,classification,category,file_hospital,file_partnership::text,agreement::text from welmity_admin.agreement_documents where id=$1 and file_hospital is not null ${write?'for update':''}`,[id]);
  if(!create&&!doc)return fail(409,'Select an uploaded file, not a declared fingerprint.');
  const level=create?text(b.classification):doc.classification,category=create?text(b.category):doc.category;
  if(!classifications.includes(level)||!fileCategories.includes(category))return fail(400,'Choose a category and classification.');
  if(level==='Highly restricted'&&!allowed('highly-restricted'))return denied();
  if(create&&(b.legal_hold===true||until)&&!allowed('manage'))return denied();
  if(doc&&write&&(doc.archived||doc.legal_hold||doc.revision!==b.revision))return fail(409,'Document changed, archived or on hold. Reopen it.');
  const agreement=create?(b.agreement?key(b.agreement):null):doc.agreement;
  if(agreement&&!policy.allows(A,'read',agreement))return denied();
  const parent=agreement?await one(`select g.party_key,g.partnership::text,g.revision,s.frozen,s.phase from welmity_admin.agreements g left join welmity_admin.agreement_steps s on s.agreement=g.id and s.revision=g.revision where g.id=$1 and g.party_kind='Hospital'`,[agreement]):null;
  if(agreement&&!parent)return denied();
  if(create&&parent&&parent.revision!==b.agreement_revision)return fail(409,'Agreement changed. Reselect its current revision.');
  const hospital=create?(parent?.party_key??text(b.hospital)):doc.file_hospital;
  const pt=create?(parent?.partnership??(b.partnership?key(b.partnership):null)):doc.file_partnership;
  if(parent&&(parent.party_key!==hospital||parent.partnership!==pt)||pt&&!policy.allows(P,'read',pt))return denied();
  const site=await one(`select h.hospital_number::text number,i.provenance from welmity_admin.hospital_master h join welmity_admin.site_index i on i.hospital=h.slug where h.slug=$1 and ($2::text[] is null or h.slug=any($2)) and ($3::bigint is null or exists(select from welmity_admin.hospital_partnerships p where p.id=$3 and p.hospital_slug=h.slug))`,[hospital,policy.lookupCeiling('hospitals'),pt]);
  if(!site?.number)return denied();
  if(file&&site.provenance!=='genuine'&&b.synthetic!==true)return fail(400,'Synthetic hospital: confirm this file contains synthetic data only.');
  const current=doc?await one(`select o.*,o.document::text as document,o.agreement::text as agreement,o.partnership::text as partnership from welmity_admin.agreement_document_versions v join welmity_admin.confidential_objects o on o.id=v.custody where v.document=$1 and ($2::int is null or v.version=$2) order by v.version desc limit 1`,[id,!write&&b.version?Number(b.version):null]):null;
  if(doc&&(!current||current.hospital!==hospital||String(current.hospital_number)!==site.number))return fail(409,'Stored version unavailable.');
  if(!file){
   if(!Number.isSafeInteger(b.version)||current.version!==b.version||doc.revision!==b.revision||op==='preview'&&current.mime!=='application/pdf')return fail(409,'Reopen the document and choose a valid version.');
   if(!policy.allows(D,'history',id)&&await one('select 1 from welmity_admin.agreement_document_versions where document=$1 and version>$2',[id,current.version]))return denied();
   if(verified){
    if(current.id!==verified)return denied();
    await one('insert into welmity_admin.agreement_access(resource,operation,targets) values($1,$2,$3)',[D,op,[id,String(current.version)]]);
   }
   return current;
  }
  const version=current?current.version+1:1,ar=parent?.revision??null;
  const purpose=String(b.purpose||'Supporting document'),signing=['Signed agreement','Execution evidence'].includes(purpose);
  if(!signing&&!['Draft agreement','Supporting document'].includes(purpose))return denied();
  const linkable=agreement&&policy.allows(A,'documents',agreement)&&(a.is_owner||a.permissions.includes(A+'.documents'));
  if(b.purpose&&!linkable)return denied();
  if(signing&&(!parent?.frozen||!['Ready for signing','Awaiting signatures'].includes(parent.phase)||file.mime!=='application/pdf'||b.frozen!==parent.frozen))return fail(409,'Choose a PDF and reopen the frozen signing round.');
  const link=async(document:string,v:number)=>{
   if(!linkable)return;
   await c.query(`insert into welmity_admin.agreement_file_links(agreement,revision,frozen,document,version,purpose) values($1,$2,$3,$4,$5,$6) on conflict do nothing`,[agreement,ar,parent.frozen,document,v,purpose]);
  };
  const separate=b.separate===true;
  if((separate||b.attempt!==undefined)&&!/^[a-f0-9-]{36}$/.test(String(b.attempt)))return denied();
  const request=sha(JSON.stringify([id,doc?.revision,hospital,pt,agreement,ar,level,category,title,description,until,b.legal_hold===true,file.hash,file.name,purpose,separate,b.attempt??null]));
  let obj=await one('select * from welmity_admin.confidential_objects where actor=welmity_admin.site_actor() and request_hash=$1',[request]);
  if(obj){
   const receipt=await one(`select d.id::text,d.reference,d.revision from welmity_admin.agreement_document_versions v join welmity_admin.agreement_documents d on d.id=v.document where v.custody=$1`,[obj.id]);
   if(receipt){if(verified)return receipt;if(b.attempt)return {receipt};obj=null}
  }
  if(!obj&&!verified){
   const matches=(await c.query(`select d.id::text,d.reference,d.title,d.revision,d.classification,v.version,o.filename,o.bytes,d.agreement::text,d.file_partnership::text partnership
    from welmity_admin.confidential_objects o join welmity_admin.agreement_document_versions v on v.custody=o.id join welmity_admin.agreement_documents d on d.id=v.document
    where o.hospital=$1 and o.sha256=$2 and not d.archived and ($3 or d.classification<>'Highly restricted')
    and ($4::text[] is null or d.id::text=any($4)) and (d.agreement is null or $5::text[] is null or d.agreement::text=any($5))
    and (d.file_partnership is null or $6::text[] is null or d.file_partnership::text=any($6))
    and ($7 or not exists(select from welmity_admin.agreement_document_versions n where n.document=d.id and n.version>v.version))
    order by d.id desc limit 20`,[hospital,file.hash,allowed('highly-restricted'),policy.ids(D),policy.ids(A),policy.ids(P),allowed('history')])).rows;
   const visible=matches.filter(r=>policy.allows(D,'read',r.id)&&(!r.agreement||policy.allows(A,'read',r.agreement))&&(!r.partnership||policy.allows(P,'read',r.partnership)));
   if(b.reuse){
    const match=visible.find(r=>r.id===b.reuse&&r.version===b.sourceVersion);
    if(!match||!policy.allows(D,'download',match.id)||!allowed('download')||agreement&&!linkable||until||b.legal_hold===true)return denied();
    if(create)await link(match.id,match.version);
    await one('insert into welmity_admin.agreement_access(resource,operation,targets) values($1,$2,$3)',[D,'reuse',[match.id,String(match.version),agreement||hospital]]);
    return {receipt:{id:match.id,reference:match.reference,revision:match.revision,reused:true}};
   }
   if(visible.length&&!separate){
    await one('insert into welmity_admin.agreement_access(resource,operation,targets) values($1,$2,$3)',[D,'duplicate',visible.map(r=>r.id)]);
    return {duplicates:visible.map(r=>({id:r.id,version:r.version,title:r.title,reference:r.reference,filename:r.filename,classification:r.classification,reusable:allowed('download')&&policy.allows(D,'download',r.id)&&(!agreement||!!linkable)&&!until&&b.legal_hold!==true})),canSeparate:create||!await one('select 1 from welmity_admin.agreement_document_versions where document=$1 and sha256=$2',[id,file.hash])};
   }
   if(!create&&await one('select 1 from welmity_admin.agreement_document_versions where document=$1 and sha256=$2',[id,file.hash]))return fail(409,'Identical version already stored. Use Upload Confidential Document for a separate reference.');
  }
  if(verified){
   if(!obj||obj.id!==verified||obj.version!==version)return fail(409,'Record changed during transfer. Check the register.');
   await one(`select set_config('welmity.file_verified',$1,true),set_config('welmity.file_parent',$2,true)`,[verified,obj.folder_object]);
   const result=create?await one(`insert into welmity_admin.agreement_documents(id,agreement,file_hospital,file_partnership,title,category,description,classification,retain_until,legal_hold) overriding system value values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id::text,reference,revision`,[obj.document,agreement,hospital,pt,title,category,description,level,until,b.legal_hold===true]):await one(`update welmity_admin.agreement_documents set updated_at=clock_timestamp() where id=$1 and revision=$2 and not archived and not legal_hold returning id::text,reference,revision`,[id,doc.revision]);
   if(!result)return fail(409,'Document changed. Reopen the register.');
   if(b.purpose)await link(result.id,version);
   await one('insert into welmity_admin.agreement_access(resource,operation,targets) values($1,$2,$3)',[D,op,[result.id,String(version)]]);
   return result;
  }
  if(!obj&&ids){
   obj=await one(`insert into welmity_admin.confidential_objects(document,version,prior_revision,hospital,partnership,agreement,agreement_revision,classification,category,sha256,request_hash,drive_object,folder_object,hospital_number,filename,mime,bytes) values(coalesce($1::bigint,welmity_admin.reserve_document_number()),$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) on conflict do nothing returning *`,[id??null,version,doc?.revision??0,hospital,pt,agreement,ar,level,category,file.hash,request,ids[0],current?.folder_object??ids[1],site.number,file.name,file.mime,file.size]);
   if(!obj)return fail(409,'File already reserved. Retry with the original details or ask the register manager to reconcile it.');
  }
  return obj;
 })}
 let obj=await phase();
 if(obj?.duplicates)return obj;
 if(obj?.receipt)return {item:obj.receipt};
 const providerFailure=()=>fail(502,'Drive transfer or verification failed. Check the register, then retry the same file.');
 const token=await pilotToken().catch(providerFailure);
 if(!obj&&file)obj=await phase(await hospitalDriveIds(token).catch(providerFailure));
 if(obj?.duplicates)return obj;
 if(obj?.receipt)return {item:obj.receipt};
 if(!obj)return fail(409,'File reservation unavailable.');
 if(file){
  if(Number(obj.bytes)!==file.size||obj.sha256!==file.hash||obj.mime!==file.mime)return fail(409,'File reservation mismatch.');
  const name=await transfer(token,obj,true).catch(providerFailure);
  const next=await sendPart(work=>run((c,a)=>a.id===principal?work(c):denied()),token,obj.drive_object,obj.folder_object,name,file);
  if(next<file.size)return {next};
 }
 await transfer(token,obj).catch(()=>fail(502,'Drive identity, folder access, file size or SHA-256 could not be verified. Retry the same file.'));
 if(file)return {item:await phase(undefined,obj.id)};
 const {bytes,size,digest}=await readPart(token,obj.drive_object,Number(obj.bytes),obj.sha256,Number(b.offset??0));
 await phase(undefined,obj.id);
 return {data:bytes.toString('base64'),size,digest,filename:obj.filename,mime:obj.mime};
}

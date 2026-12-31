import type {PoolClient} from 'pg';
import {emsPolicy} from './ems-access-db';
import {sendPart,readPart} from './drive-ranges';
import {hospitalDriveIds,pilotToken} from './drive-documents';
import {parseUpload,transfer,sha} from './confidential-drive';
import {validDates} from './doctor-intake';
type Run=<T>(fn:(c:PoolClient,a:Parameters<typeof emsPolicy>[1])=>Promise<T>)=>Promise<T>;
export async function doctorFiles(b:Record<string,unknown>,run:Run,fail:(n:number,s:string)=>never){
 const slug=String(b.slug||''),op=String(b.op),read=op==='download',create=op==='upload';
 const denied=()=>fail(403,'Doctor evidence unavailable.');
 if(!slug||!['upload','replace','download'].includes(op)||!create&&!/^\d{1,18}$/.test(String(b.id)))return denied();
 const file=read?null:parseUpload(b,fail);
 let actor='';
 const phase=(ids?:string[],verified?:string):Promise<any>=>run(async(c,a)=>{
  if(a.qa_account||a.must_change_password||actor&&actor!==a.id)return denied();actor=a.id;
  const policy=await emsPolicy(c,a),allows=(k:string)=>policy.allows('doctors','file-'+k,slug);
  if(!policy.allows('doctors','read',slug)||!allows('view')||!allows(op))return denied();
  const one=async(sql:string,args:unknown[])=>(await c.query(sql,args)).rows[0];
  const dr=await one(`select d.doctor_number::text num,n.provenance from welmity_admin.doctor_master d join welmity_admin.doctor_network n on n.doctor=d.slug where d.slug=$1 for update of d`,[slug]);
  if(!dr||['qa','synthetic'].includes(dr.provenance))return denied();
  const old=create?null:await one(`select *,coalesce(document,id)::text ref,retain_until::text until_date from welmity_admin.doctor_files where doctor=$1 and id=$2 and verified is not null`,[slug,b.id]);
  if(!create&&!old)return denied();
  const classification=String(old?.classification??b.classification),category=String(old?.category??b.category);
  if(!['Confidential','Highly restricted','Restricted'].includes(classification)||classification==='Highly restricted'&&!allows('highly-restricted')||!['Profile photo','Registration','Qualification','Professional evidence'].includes(category))return denied();
  const log=async(id:string)=>one(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,'doctors',$2,$3)`,[actor,'doctor_file_'+op,slug+':'+id]);
  if(!file){if(verified){if(verified!==old.id)return denied();await log(old.id)}return {...old,document:old.ref,num:dr.num}}
  if(category==='Profile photo'&&!file.mime.startsWith('image/'))return fail(400,'Use JPEG or PNG for a profile photo.');
  const until=old?old.until_date:String(b.until||'')||null,hold=old?old.legal_hold:b.hold===true;
  if(create&&(hold||until)&&!allows('manage'))return denied();
  if(until&&!validDates({expires_on:until}))return fail(400,'Invalid retention date.');
  const request=sha(JSON.stringify([slug,old?.id,category,classification,until,hold,file.name,file.hash]));
  let obj=await one('select * from welmity_admin.doctor_files where actor=$1 and request_hash=$2',[actor,request]);
  if(obj?.verified)return {complete:true};
  if(old&&await one('select 1 from welmity_admin.doctor_files where document=$1 and verified is not null and version>$2',[old.ref,old.version]))return fail(409,'Select the latest file version.');
  if(await one('select 1 from welmity_admin.doctor_files where doctor=$1 and sha256=$2 and verified is not null',[slug,file.hash]))return fail(409,'File cannot be registered again. Review existing evidence.');
  if(verified){
   if(!obj||obj.id!==verified)return denied();
   await one('update welmity_admin.doctor_files set verified=now() where id=$1 returning id',[verified]);await log(verified);return {complete:true};
  }
  if(!obj&&ids)obj=await one(`insert into welmity_admin.doctor_files(doctor,document,version,category,classification,filename,mime,bytes,sha256,drive_object,folder_object,request_hash,retain_until,legal_hold) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning *`,[slug,old?.ref??null,(old?.version??0)+1,category,classification,file.name,file.mime,file.size,file.hash,ids[0],old?.folder_object??ids[1],request,until,hold]);
  return obj?{...obj,document:obj.document??obj.id,num:dr.num}:null;
 });
 let obj=await phase();if(obj?.complete)return {saved:true};
 const unavailable=()=>fail(502,'Private storage verification failed. Retry with the original file.');
 const token=await pilotToken().catch(unavailable);
 if(!obj)obj=await phase(await hospitalDriveIds(token).catch(unavailable));
 if(!obj)return unavailable();if(obj.complete)return {saved:true};
 if(file){
  const name=await transfer(token,obj,true,obj.num).catch(unavailable);
  const next=await sendPart(work=>run((c,a)=>a.id===actor?work(c):denied()),token,obj.drive_object,obj.folder_object,name,file);
  if(next<file.size)return {next};
 }
 await transfer(token,obj,false,obj.num).catch(unavailable);
 if(file){await phase(undefined,obj.id);return {saved:true}}
 const {bytes,size,digest}=await readPart(token,obj.drive_object,Number(obj.bytes),obj.sha256,Number(b.offset??0));
 await phase(undefined,obj.id);return {data:bytes.toString('base64'),size,digest,filename:obj.filename,mime:obj.mime};
}
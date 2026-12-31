import {part,readPart,sendPart} from './drive-ranges';
import type {PoolClient} from 'pg';
import {networkAccess} from './network-access-db';
import {hospitalDriveIds,hospitalTransfer,pilotEnabled,pilotToken,type HospitalMapping} from './drive-documents';

type Input=Record<string,unknown>;
type Actor=Parameters<typeof networkAccess>[1];
type Run=<T>(work:(c:PoolClient,a:Actor)=>Promise<T>)=>Promise<T>;
type Fail=(status:number,message:string)=>never;
const categories=['Logo','Hospital Photographs','Media','General Documents'];
export async function hospitalMedia(b:Input,run:Run,fail:Fail){
 const {op,id,category}=b;
 const site=typeof b.site==='string'?b.site:'';
 if(!site||site.length>100||typeof op!=='string'||!['list','upload','replace','remove','preview','download'].includes(op))return fail(400,'Invalid hospital file request.');
 const write=op==='upload'||op==='replace';
 if(op==='list'||op==='upload'){if(id!=null)return fail(400,'Unexpected file selection.')}
 else if(typeof id!=='string'||!/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))return fail(400,'Select a hospital file.');
 const verb=op==='list'||op==='preview'?'file-view':'file-'+op;
 let principal='';
 function guarded<T>(work:(c:PoolClient)=>Promise<T>){return run(async(c,a)=>{
  const access=await networkAccess(c,a);
  if(principal&&principal!==a.id||!access.allows('hospitals',verb,site)||!access.allows('hospitals','file-view',site))return fail(403,'Hospital file access unavailable.');
  principal=a.id;
  const found=await c.query("select set_config('welmity.media_site',hospital,true) from welmity_admin.site_index where hospital=$1",[site]);
  if(!found.rowCount)return fail(404,'Hospital not found.');
  return work(c);
 })}
 const list=(c:PoolClient)=>c.query(`select f.id,f.name,f.category,f.mime,f.size_bytes,f.created_at from welmity_admin.site_files f join welmity_admin.site_index i on f.provider=i.id where i.hospital=$1 order by f.created_at desc,f.id limit 101 offset $2`,[site,Number.isSafeInteger(b.offset)&&Number(b.offset)>0?Math.min(100000,Number(b.offset)):0]);
 async function mapped(phase:string,p:Input){return guarded(async c=>{
  try{return (await c.query<{mapping:HospitalMapping}>('select welmity_admin.site_drive($1,$2,$3::jsonb) mapping',[site,phase,p])).rows[0].mapping}
  catch(e){if(['P0001','P0002','23505'].includes((e as {code?:string}).code??''))return fail(409,'The file changed. Reopen the gallery and retry.');throw e}
 })}
 if(op==='list')return guarded(async c=>{const {rows}=await list(c);return {rows:rows.slice(0,100),more:rows.length>100,enabled:pilotEnabled()}});
 if(op==='remove'){await mapped('remove',{id});return {ok:true}}
 await guarded(async()=>true);
 let file:ReturnType<typeof part>|undefined;
 if(write){
  if(typeof category!=='string'||!categories.includes(category))return fail(400,'Choose a permitted category.');
  const input=b.file as Input;
  if(input?.nonConfidential!==true||typeof input.name!=='string'||!/^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,119}$/.test(input.name)||input.name.includes('..'))return fail(400,'Confirm non-confidential content and use a simple filename.');
  file=part(b,input.name);
  if(input.mime!==file.mime||!['image/png','image/jpeg',...(category==='General Documents'?['application/pdf']:[])].includes(file.mime))return fail(415,'Choose JPEG or PNG. PDFs are allowed only in General Documents.');
 }
 if(!pilotEnabled())return fail(503,'Drive file operations are disabled.');
 const token=await pilotToken().catch(()=>fail(503,'Drive authorization unavailable.'));
 const mapping=file?await mapped('reserve',{id,category,ids:await hospitalDriveIds(token).catch(()=>fail(503,'Drive reservation unavailable.')),name:file.name,sha:file.hash,mime:file.mime,size:file.size}):await mapped(op,{id});
 const row=mapping.file;
 const problem=()=>fail(502,'Drive folder or stored file could not be verified. Check access and retry.');
 if(file){
  if(Number(row.size_bytes)!==file.size)return fail(409,'Hospital reservation size changed.');
  const input={...file,sha:file.hash};
  await hospitalTransfer(token,mapping,input,false,true).catch(problem);
  const next=await sendPart(guarded,token,row.drive_id,mapping.folders[3].id,file.name,file);
  if(next<file.size)return {next};
  await hospitalTransfer(token,mapping,input).catch(problem);
  await mapped('finish',{id:row.id});return {ok:true};
 }
 await hospitalTransfer(token,mapping).catch(problem);
 const {bytes,size,digest}=await readPart(token,row.drive_id,Number(row.size_bytes),row.sha256,Number(b.offset??0));
 return guarded(async c=>{
  if(!bytes||!(await c.query('select 1 from welmity_admin.site_files f join welmity_admin.site_index i on f.provider=i.id where i.hospital=$1 and f.id=$2',[site,id])).rowCount)return fail(409,'This version is no longer available.');
  return {size,digest,mime:mapping.file.mime,name:mapping.file.name,data:bytes.toString('base64')};
 });
}
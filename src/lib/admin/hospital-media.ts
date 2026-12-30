import type {PoolClient} from 'pg';
import {networkAccess} from './network-access-db';
import {hospitalDriveIds,hospitalTransfer,pilotEnabled,pilotToken,validatePilotFile,type HospitalMapping,type PilotFile} from './drive-documents';

type Input=Record<string,unknown>;
type Actor=Parameters<typeof networkAccess>[1];
type Run=<T>(work:(c:PoolClient,a:Actor)=>Promise<T>)=>Promise<T>;
type Fail=(status:number,message:string)=>never;
const categories=['Logo','Hospital Photographs','Media','General Documents'];
function content(input:unknown,category:string){
 const file=validatePilotFile(input);
 if(file.subfolderName||Object.keys(input as Input).some(k=>!['name','mime','data','nonConfidential'].includes(k)))throw Error('Unexpected destination.');
 const b=file.bytes;
 if(file.mime==='application/pdf'){
  const pdf=b.toString('latin1');
  if(category!=='General Documents'||!/^%PDF-[12]\.\d/.test(pdf)||!pdf.trimEnd().endsWith('%%EOF')||!pdf.includes('startxref')||/\/(?:JS|JavaScript|Launch|OpenAction|EmbeddedFile|RichMedia|Encrypt)\b/i.test(pdf))throw Error('Use a plain, non-encrypted PDF in General Documents.');
 }else if(file.mime==='image/png'){
  if(b.length<45||b.toString('ascii',12,16)!=='IHDR'||b.toString('ascii',b.length-8,b.length-4)!=='IEND'||!b.readUInt32BE(16)||!b.readUInt32BE(20)||b.readUInt32BE(16)*b.readUInt32BE(20)>25000000)throw Error('Invalid or oversized PNG.');
 }else if(b.length<32||b.readUInt16BE(b.length-2)!==0xffd9||!b.includes(Buffer.from([255,218])))throw Error('Invalid JPEG.');
 return file;
}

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
 let file:PilotFile|undefined;
 if(write){
  if(typeof category!=='string'||!categories.includes(category))return fail(400,'Choose a permitted category.');
  try{file=content(b.file,category)}catch(e){return fail(400,(e as Error).message)}
 }
 if(!pilotEnabled())return fail(503,'Drive file operations are disabled.');
 const token=await pilotToken().catch(()=>fail(503,'Drive authorization unavailable.'));
 const mapping=file?await mapped('reserve',{id,category,ids:await hospitalDriveIds(token).catch(()=>fail(503,'Drive reservation unavailable.')),name:file.name,sha:file.sha,mime:file.mime,size:file.bytes.length}):await mapped(op,{id});
 const bytes=await hospitalTransfer(token,mapping,file).catch(()=>fail(502,'Drive could not verify the destination or file. Retry the same file; persistent conflicts require administrator review.'));
 if(file){await mapped('finish',{id:mapping.file.id});return {ok:true}}
 return guarded(async c=>{
  if(!bytes||!(await c.query('select 1 from welmity_admin.site_files f join welmity_admin.site_index i on f.provider=i.id where i.hospital=$1 and f.id=$2',[site,id])).rowCount)return fail(409,'This version is no longer available.');
  return {mime:mapping.file.mime,name:mapping.file.name,data:bytes.toString('base64')};
 });
}
import {transaction} from '../../../lib/admin/db';
import {outboundStorageEnabled,readAttachment,type StoredAttachment} from '../../../lib/server/whatsapp-attachment-storage';
import {ATTACHMENT_TYPES,validMime} from '../../../lib/server/whatsapp-attachment-crypto';
import {validMediaProof,proofDigest} from '../../../lib/server/whatsapp-outbound-media';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store, max-age=0','CDN-Cache-Control':'no-store','Netlify-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; sandbox"};
async function serve(r:Request,head:boolean){
 const missing=()=>new Response(null,{status:404,headers});
 if(!outboundStorageEnabled()||process.env.WELMITY_WHATSAPP_ENABLED!=='true'||process.env.WELMITY_WHATSAPP_FREEFORM_ENABLED!=='true')return missing();
 const params=new URL(r.url).searchParams;
 const request=params.get('requestId'),proof=params.get('proof');
 if(params.size!==2||!request||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(request)||!validMediaProof(proof))return missing();
 const digest=proofDigest(proof);
 const pull=(mode:string)=>transaction(async c=>(await c.query<StoredAttachment>('select * from welmity_admin.whatsapp_outbound_pull($1,$2,$3)',[request,digest,mode])).rows[0]);
 try{
  const row=await pull(head?'head':'check');
  if(!row||!validMime(row.mime))return missing();
  const responseHeaders={...headers,'Content-Type':row.mime,'Content-Length':String(row.size_bytes),
   'Content-Disposition':`inline; filename="WA-${row.id.slice(0,8)}.${ATTACHMENT_TYPES[row.mime]}"`};
  if(head)return new Response(null,{headers:responseHeaders});
  let bytes:Buffer;
  try{bytes=await readAttachment(row);}catch{
   await transaction(c=>c.query('select welmity_admin.whatsapp_outbound_read_failed($1,$2)',[request,digest]));
   return new Response(null,{status:503,headers});
  }
  if(!await pull('get'))return missing();
  return new Response(new Uint8Array(bytes),{headers:responseHeaders});
 }catch{return new Response(null,{status:503,headers});}
}
export const HEAD=(r:Request)=>serve(r,true);
export const GET=(r:Request)=>serve(r,false);
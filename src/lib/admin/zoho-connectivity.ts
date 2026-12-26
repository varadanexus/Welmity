// SERVER ONLY: imported exclusively by the authenticated admin route. Never expose credentials.
import {createHash} from 'node:crypto';
import {formattedMail} from './mail-composer-format.mjs';
type Region='in'|'com'|'eu';
type Credential={region:Region;clientId:string;clientSecret:string;refreshToken:string};
const hosts={in:['https://accounts.zoho.in','https://mail.zoho.in'],com:['https://accounts.zoho.com','https://mail.zoho.com'],eu:['https://accounts.zoho.eu','https://mail.zoho.eu']} as const;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const secret=(v:unknown):v is string=>typeof v==='string'&&v.length>=8&&v.length<=2048&&!/\s/.test(v);
const corporate=(v:string)=>/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(welmity\.com|varadanexus\.com)$/.test(v)&&v.length<=254;
export function parseZohoConfig(raw:string|undefined):Map<string,Credential>{
 const result=new Map<string,Credential>();if(!raw||raw.length>100000)return result;
 try{const v:unknown=JSON.parse(raw);if(!object(v)||Object.keys(v).length>30)return result;
 for(const [address,c] of Object.entries(v)){if(!corporate(address)||!object(c)||Object.keys(c).sort().join(',')!=='clientId,clientSecret,refreshToken,region'||!(c.region==='in'||c.region==='com'||c.region==='eu')||!secret(c.clientId)||!secret(c.clientSecret)||!secret(c.refreshToken))return new Map();result.set(address,{region:c.region,clientId:c.clientId,clientSecret:c.clientSecret,refreshToken:c.refreshToken});}
 return result;}catch{return new Map();}
}
export const zohoConfig=()=>parseZohoConfig(process.env.WELMITY_ZOHO_CONNECTIONS_JSON);
export const zohoEnabled=()=>process.env.WELMITY_ZOHO_CONNECTION_ENABLED==='true'&&process.env.WELMITY_ZOHO_PLAN_CONFIRMED==='true';
export function verifyAccount(data:unknown,address:string){
 if(!object(data)||!object(data.status)||data.status.code!==200||!Array.isArray(data.data))return null;
 const matches=data.data.filter((a:unknown)=>{if(!object(a)||a.type!=='ZOHO_ACCOUNT'||a.enabled!==true||a.status!==true||a.mailboxStatus!=='enabled'||typeof a.accountId!=='string'||!/^\d{1,32}$/.test(a.accountId))return false;
 return Array.isArray(a.emailAddress)&&a.emailAddress.some((e:unknown)=>object(e)&&e.isConfirmed===true&&typeof e.mailId==='string'&&e.mailId.toLowerCase()===address&&(e.isPrimary===true||e.isAlias===true));});
 if(matches.length!==1)return null;const a=matches[0] as Record<string,unknown>;const alias=(a.emailAddress as Record<string,unknown>[]).some(e=>typeof e.mailId==='string'&&e.mailId.toLowerCase()===address&&e.isConfirmed===true&&e.isAlias===true);
 return {accountId:String(a.accountId),alias};
}
type Cached={token:string;until:number};const cache=new Map<string,Cached>();const pending=new Map<string,Promise<string>>();
async function jsonResponse(r:Response):Promise<unknown>{if(!r.ok||!r.body)throw Error('provider');const reader=r.body.getReader();let size=0;const chunks:Uint8Array[]=[];try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>1048576)throw Error('response');chunks.push(next.value);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}finally{await reader.cancel().catch(()=>{});}}
async function accessToken(c:Credential,request:typeof fetch){const key=createHash('sha256').update(JSON.stringify(c)).digest('hex');const cached=cache.get(key);if(cached&&cached.until>Date.now())return cached.token;const existing=pending.get(key);if(existing)return existing;
 const task=(async()=>{const r=await request(hosts[c.region][0]+'/oauth/v2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:c.clientId,client_secret:c.clientSecret,refresh_token:c.refreshToken,grant_type:'refresh_token'}),signal:AbortSignal.timeout(5000),cache:'no-store',redirect:'error'});const v=await jsonResponse(r);if(!object(v)||!secret(v.access_token)||typeof v.expires_in!=='number'||v.expires_in<60)throw Error('oauth');if(cache.size>=30)cache.clear();cache.set(key,{token:v.access_token,until:Date.now()+Math.min(2700,v.expires_in-30)*1000});return v.access_token;})();pending.set(key,task);try{return await task;}finally{pending.delete(key);}}
export async function probeZoho(address:string,c:Credential,request:typeof fetch=fetch):Promise<'verified_primary'|'verified_alias'|'identity_mismatch'|'provider_unavailable'>{try{const token=await accessToken(c,request);const r=await request(hosts[c.region][1]+'/api/accounts',{method:'GET',headers:{Accept:'application/json',Authorization:'Zoho-oauthtoken '+token},signal:AbortSignal.timeout(5000),cache:'no-store',redirect:'error'});const v=await jsonResponse(r);const matched=verifyAccount(v,address);return matched?(matched.alias?'verified_alias':'verified_primary'):'identity_mismatch';}catch{return 'provider_unavailable';}}
// Separate opt-in read grant; preserve the original account verification credentials.
export const zohoReadConfig=()=>parseZohoConfig(process.env.WELMITY_ZOHO_READ_CONNECTIONS_JSON);
export const zohoReadEnabled=()=>zohoEnabled()&&process.env.WELMITY_ZOHO_READ_ENABLED==='true';
export const zohoReadPageSize=20;
// Send authorization is separate from account and inbox access.
export const zohoSendConfig=()=>parseZohoConfig(process.env.WELMITY_ZOHO_SEND_CONNECTIONS_JSON);
export const zohoSendEnabled=()=>zohoEnabled()&&process.env.WELMITY_ZOHO_SEND_ENABLED==='true';
export type ZohoSendInput={id:string;mailboxId:string;replyId:string|null;to:string;cc:string;bcc:string;subject:string;content:string;confirmed:true;format?:'formatted'};
export function validateZohoSend(v:unknown):ZohoSendInput|null{
 if(!object(v))return null;const keys=Object.keys(v).sort().join(',');if(keys!=='bcc,cc,confirmed,content,id,mailboxId,replyId,subject,to'&&(keys!=='bcc,cc,confirmed,content,format,id,mailboxId,replyId,subject,to'||v.format!=='formatted'))return null;
 const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
 const address=(s:string)=>s.length<=254&&/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(s);
 function recipients(x:unknown,required=false){if(typeof x!=='string'||x.length>4000||/[\u0000-\u001f\u007f]/.test(x))return null;if(!x.trim())return required?null:'';const list=x.split(',').map(s=>s.trim());if(!list.every(address))return null;return [...new Set(list)].join(',');}
 const to=recipients(v.to,true),cc=recipients(v.cc),bcc=recipients(v.bcc);
 if(!uuid(v.id)||!uuid(v.mailboxId)||!(v.replyId===null||providerId(v.replyId))||v.confirmed!==true||!to||cc===null||bcc===null||typeof v.subject!=='string'||!v.subject.trim()||v.subject.length>200||/[\u0000-\u001f\u007f]/.test(v.subject)||typeof v.content!=='string'||!v.content.trim()||v.content.length>12000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v.content))return null;
 return {id:v.id,mailboxId:v.mailboxId,replyId:v.replyId,to,cc,bcc,subject:v.subject.trim(),content:v.content,confirmed:true,...(v.format==='formatted'?{format:'formatted' as const}:{})};
}
// Stage ordinary (not inline) binary attachments under the verified sending account.
export const zohoOutgoingAttachmentsEnabled=()=>zohoSendEnabled()&&process.env.WELMITY_ZOHO_OUTGOING_ATTACHMENTS_ENABLED==='true';
export const zohoLocalAttachmentsEnabled=()=>zohoOutgoingAttachmentsEnabled()&&process.env.WELMITY_ZOHO_LOCAL_ATTACHMENTS_ENABLED==='true';
export type OutgoingZohoFile={name:string;mime:string;bytes:Buffer};
async function stageOutgoingFile(host:string,accountId:string,headers:Record<string,string>,file:OutgoingZohoFile,request:typeof fetch){
 if(!/^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,119}$/.test(file.name)||file.name.includes('..')||file.bytes.length<1||file.bytes.length>2097152||attachmentMime(file.name)!==file.mime||!attachmentMatches(file.name,file.bytes))throw Error('Invalid attachment.');
 const url=host+'/api/accounts/'+accountId+'/messages/attachments?'+new URLSearchParams({fileName:file.name,isInline:'false'});
 const value=await jsonResponse(await request(url,{method:'POST',headers:{...headers,'Content-Type':'application/octet-stream'},body:new Uint8Array(file.bytes),signal:AbortSignal.timeout(10000),redirect:'error',cache:'no-store'}));
 if(!object(value)||!object(value.status)||value.status.code!==200||!object(value.data))throw Error('Attachment upload not verified.');
 const {storeName,attachmentName,attachmentPath}=value.data;
 if(typeof storeName!=='string'||!/^\d{1,64}$/.test(storeName)||attachmentName!==file.name||typeof attachmentPath!=='string'||!attachmentPath.startsWith('/Mail/')||attachmentPath.length>512||/[\u0000-\u001f\u007f]/.test(attachmentPath)||attachmentPath.includes('..'))throw Error('Attachment reference not verified.');
 return {storeName,attachmentName,attachmentPath};
}

export async function sendZohoMail(address:string,c:Credential,d:ZohoSendInput,request:typeof fetch=fetch,files:OutgoingZohoFile[]=[],primaryOnly=false):Promise<'accepted'|'not_submitted'|'unknown'>{
 let submitted=false;
 try{const token=await accessToken(c,request),host=hosts[c.region][1];const headers={Accept:'application/json',Authorization:'Zoho-oauthtoken '+token};
 const identity=verifyAccount(await jsonResponse(await request(host+'/api/accounts',{method:'GET',headers,signal:AbortSignal.timeout(5000),redirect:'error',cache:'no-store'})),address);
 if(!identity||primaryOnly&&identity.alias)return 'not_submitted';
 const attachments:Awaited<ReturnType<typeof stageOutgoingFile>>[]=[];
 if(files.length){if(!zohoOutgoingAttachmentsEnabled()||d.replyId||files.length>3||files.reduce((n,f)=>n+f.bytes.length,0)>6*1024*1024||new Set(files.map(f=>f.name.toLowerCase())).size!==files.length)return 'not_submitted';for(const file of files)attachments.push(await stageOutgoingFile(host,identity.accountId,headers,file,request));}
 const params={fromAddress:address,toAddress:d.to,...(d.cc?{ccAddress:d.cc}:{}),...(d.bcc?{bccAddress:d.bcc}:{}),subject:d.subject,content:d.format==='formatted'?formattedMail(d.content):d.content,mailFormat:d.format==='formatted'?'html':'plaintext',encoding:'UTF-8',askReceipt:'no',...(d.replyId?{action:'reply'}:{}),...(attachments.length?{attachments}:{})};
 // Once submission starts, failures are ambiguous. Never retry a send automatically.
 submitted=true;
 const r=await request(host+'/api/accounts/'+identity.accountId+'/messages'+(d.replyId?'/'+d.replyId:''),{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(params),signal:AbortSignal.timeout(10000),redirect:'error',cache:'no-store'});
 const v=await jsonResponse(r);return object(v)&&object(v.status)&&v.status.code===200?'accepted':'unknown';
 }catch{return submitted?'unknown':'not_submitted';}
}

export type ZohoReadRequest={mailboxId:string;folder:'inbox'|'sent';start:number;filter:'all'|'read'|'unread';threadId:string|null;messageId:string|null};
const providerId=(v:unknown):v is string=>typeof v==='string'&&/^\d{1,32}$/.test(v);
export function validateZohoRead(v:unknown):ZohoReadRequest|null{
 if(!object(v)||Object.keys(v).sort().join(',')!=='filter,folder,mailboxId,messageId,start,threadId')return null;
 const {mailboxId,folder,start,filter,threadId,messageId}=v;
 if(typeof mailboxId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(mailboxId)||!(folder==='inbox'||folder==='sent')||typeof start!=='number'||!Number.isSafeInteger(start)||start<1||start>1001||(start-1)%zohoReadPageSize!==0||!(filter==='all'||filter==='read'||filter==='unread')||!(threadId===null||providerId(threadId))||!(messageId===null||providerId(messageId)))return null;
 return {mailboxId,folder,start,filter,threadId,messageId};
}
const payload=(v:unknown)=>{if(!object(v)||!object(v.status)||v.status.code!==200||!('data' in v))throw Error('provider');return v.data;};
function plainMail(v:unknown,limit:number){
 if(typeof v!=='string')return '';
 // Render as escaped React text only. Strip common non-content blocks/tags; no HTML, links or remote resources are interpreted.
 return v.slice(0,Math.min(200000,limit*8)).replace(/<!--[^]*?-->/g,'').replace(/<(script|style|head)\b[^>]*>[^]*?<\/\1\s*>/gi,'').replace(/<\/?(?:div|p|br|li|tr|h[1-6])\b[^<>]*>/gi,'\n').replace(/<[^<>]*>/g,'').replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/gi,(_,e:string)=>(({'amp':'&','lt':'<','gt':'>','quot':'"','apos':"'",'nbsp':' ','#39':"'"} as Record<string,string>)[e.toLowerCase()]??'')).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/\n{3,}/g,'\n\n').trim().slice(0,limit);
}
// Fetch only bounded inline raster images from the already verified Zoho mailbox.
// No sender-controlled network hosts, ordinary attachment downloads, or persistent storage.
// Provider HTML can use a bare inline ID, a CID URL, or an encoded image reference.
// Resolve only references that exactly match metadata returned for the selected message.
function imageReferenceKeys(raw:string):string[]{
 if(!raw||raw.length>2048)return [];
 const keys=new Set<string>();const add=(v:string)=>{v=v.trim().replace(/^cid:/i,'').replace(/^<|>$/g,'');if(v&&v.length<=300&&!/[\s<>\u0000-\u001f]/.test(v))keys.add(v);};
 const value=raw.trim().replace(/&amp;|&#38;|&#x26;/gi,'&');
 add(value);try{add(decodeURIComponent(value));}catch{/* malformed percent encoding */}
 try{const u=new URL(value,'https://mail.zoho.in');for(const [k,v] of u.searchParams)if(/^(?:contentid|cid|inlineid)$/i.test(k))add(v);const last=u.pathname.split('/').pop()??'';if(/__inline__img__src/i.test(last)){add(last);try{add(decodeURIComponent(last));}catch{}}}catch{/* non-URL CID */}
 return [...keys];
}
async function inlineRasterImages(html:string,path:string,get:(path:string)=>Promise<unknown>,request:typeof fetch,host:string,token:string){
 const result:Record<string,string>=Object.create(null);const references=new Map<string,Set<string>>();
 // Bounded lexical extraction, used only for matching—not rendering or arbitrary fetches.
 for(const m of html.matchAll(/<img\b[^<>]{0,16000}>/gi)){
  for(const a of m[0].matchAll(/\s(?:src|data-src|data-original|originalsrc|data-original-src|data-cid|cid|contentid|data-contentid)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)){
   const raw=a[1]??a[2]??a[3]??'';if(!raw||/^data:/i.test(raw)||raw.length>2048)continue;
   for(const key of imageReferenceKeys(raw)){if(references.size>=160&&!references.has(key))continue;const aliases=references.get(key)??new Set<string>();if(aliases.size<4)aliases.add(raw);references.set(key,aliases);}
  }
 }
 if(!references.size)return result;
 // Use the message-scoped metadata endpoint even for a non-CID image reference;
 // metadata identifies genuine inline attachments, not arbitrary external URLs.
 try{const data=payload(await get(path+'/attachmentinfo?includeInline=true'));if(!object(data)||!Array.isArray(data.inline))return result;
 let remaining=768000,attempts=0;const deadline=Date.now()+6500;
 for(const x of data.inline.slice(0,100)){
  if(attempts>=6||remaining<1024||Date.now()>=deadline)break;
  if(!object(x)||typeof x.cid!=='string'||x.cid.length>300||typeof x.attachmentName!=='string'||x.attachmentName.length>240||typeof x.attachmentSize!=='number'||!Number.isFinite(x.attachmentSize)||x.attachmentSize<=0||x.attachmentSize>Math.min(400000,remaining))continue;
  const keys=imageReferenceKeys(x.cid);const matched=keys.filter(k=>references.has(k));if(!matched.length||keys.some(k=>Object.hasOwn(result,k)))continue;
  attempts++;
  try{const params=new URLSearchParams({contentId:x.cid,fileName:x.attachmentName});const r=await request(host+path+'/inline?'+params,{method:'GET',headers:{Accept:'application/octet-stream',Authorization:'Zoho-oauthtoken '+token},signal:AbortSignal.timeout(Math.max(1,Math.min(3000,deadline-Date.now()))),cache:'no-store',redirect:'error'});if(!r.ok||!r.body)continue;
   const reader=r.body.getReader();let bytes=0;const chunks:Uint8Array[]=[];try{for(;;){const n=await reader.read();if(n.done)break;bytes+=n.value.byteLength;if(bytes>Math.min(400000,remaining))throw Error('image size');chunks.push(n.value);}}finally{await reader.cancel().catch(()=>{});}
   const b=Buffer.concat(chunks);const mime=b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'png':b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255?'jpeg':b.length>=6&&['GIF87a','GIF89a'].includes(b.subarray(0,6).toString('ascii'))?'gif':b.length>=12&&b.subarray(0,4).toString('ascii')==='RIFF'&&b.subarray(8,12).toString('ascii')==='WEBP'?'webp':null;
   if(mime){remaining-=b.length;const value='data:image/'+mime+';base64,'+b.toString('base64');const canonical=keys[0];if(canonical&&!Object.hasOwn(result,canonical))result[canonical]=value;}
  }catch{/* missing, oversized, unsupported or rejected inline image */}
 }
 }catch{/* leave content readable if provider inline metadata is unavailable */}
 return result;
}
// Cache only verified account/folder metadata; never email contents on the server.
const folderCache=new Map<string,{until:number;accountId:string;folders:unknown[]}>();
// Explicit, bounded attachment access; normal message reading remains unchanged.
export const zohoAttachmentsEnabled=()=>zohoReadEnabled()&&process.env.WELMITY_ZOHO_ATTACHMENTS_ENABLED==='true';
export type AttachmentQuery={mailboxId:string;folder:'inbox'|'sent';messageId:string;attachmentId:string|null};
export function validateAttachmentQuery(v:unknown):AttachmentQuery|null{
 if(!object(v)||Object.keys(v).sort().join(',')!=='attachmentId,folder,mailboxId,messageId')return null;
 const {mailboxId,folder,messageId,attachmentId}=v;
 if(typeof mailboxId!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(mailboxId)||!(folder==='inbox'||folder==='sent')||!providerId(messageId)||!(attachmentId===null||providerId(attachmentId)))return null;
 return {mailboxId,folder,messageId,attachmentId};
}
const attachmentMax=2*1024*1024;
export function attachmentMime(name:string):string|null{return /\.pdf$/i.test(name)?'application/pdf':/\.png$/i.test(name)?'image/png':/\.jpe?g$/i.test(name)?'image/jpeg':null;}
export function attachmentName(name:string){return name.replace(/[\u0000-\u001f\u007f/\\]/g,'_').slice(0,240)||'attachment';}
export function attachmentMatches(name:string,bytes:Buffer){const mime=attachmentMime(name);return mime==='application/pdf'&&bytes.subarray(0,5).toString()==='%PDF-'||mime==='image/png'&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||mime==='image/jpeg'&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;}
export async function readZohoAttachment(address:string,c:Credential,q:AttachmentQuery,request:typeof fetch=fetch){
 if(!validateAttachmentQuery(q))throw Error('Invalid attachment reference.');
 const token=await accessToken(c,request),host=hosts[c.region][1];
 const headers={Authorization:'Zoho-oauthtoken '+token};
 const get=async(path:string)=>jsonResponse(await request(host+path,{method:'GET',headers:{...headers,Accept:'application/json'},signal:AbortSignal.timeout(5000),cache:'no-store',redirect:'error'}));
 // Account and folder are resolved server-side, never accepted from the browser.
 const identity=verifyAccount(await get('/api/accounts'),address);if(!identity||identity.alias)throw Error('Mailbox identity mismatch.');
 const base='/api/accounts/'+identity.accountId,folders=payload(await get(base+'/folders'));
 if(!Array.isArray(folders))throw Error('Folder unavailable.');const folderName=q.folder==='inbox'?'Inbox':'Sent';
 const matched=folders.filter((f):f is Record<string,unknown>=>object(f)&&f.folderType===folderName&&f.path==='/'+folderName&&providerId(f.folderId));if(matched.length!==1)throw Error('Folder unavailable.');
 const path=base+'/folders/'+String(matched[0].folderId)+'/messages/'+q.messageId;
 const info=payload(await get(path+'/attachmentinfo?includeInline=false'));
 if(!object(info)||info.messageId!==q.messageId||!Array.isArray(info.attachments)||info.attachments.length>100)throw Error('Attachment metadata unavailable.');
 const rows=info.attachments.map(x=>{if(!object(x)||!providerId(x.attachmentId)||typeof x.attachmentName!=='string'||!x.attachmentName||x.attachmentName.length>240||typeof x.attachmentSize!=='number'||!Number.isSafeInteger(x.attachmentSize)||x.attachmentSize<0)throw Error('Invalid attachment metadata.');const name=attachmentName(x.attachmentName);return {id:x.attachmentId,name,size:x.attachmentSize,mime:attachmentMime(name)};});
 if(new Set(rows.map(x=>x.id)).size!==rows.length)throw Error('Ambiguous attachment metadata.');
 if(q.attachmentId===null)return {kind:'list' as const,rows};
 const row=rows.find(x=>x.id===q.attachmentId);if(!row||row.size<1||row.size>attachmentMax)throw Error('Attachment is missing, empty or exceeds 2 MiB.');
 const r=await request(host+path+'/attachments/'+row.id,{method:'GET',headers:{...headers,Accept:'application/octet-stream'},signal:AbortSignal.timeout(10000),cache:'no-store',redirect:'error'});
 if(!r.ok||!r.body||Number(r.headers.get('content-length')||0)>attachmentMax)throw Error('Attachment unavailable.');
 const reader=r.body.getReader(),chunks:Uint8Array[]=[];let size=0;try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>attachmentMax||size>row.size)throw Error('Attachment size mismatch.');chunks.push(next.value);}}finally{await reader.cancel().catch(()=>{});}
 if(size!==row.size)throw Error('Attachment size mismatch.');const bytes=Buffer.concat(chunks);return {kind:'file' as const,row,bytes,verifiedMime:attachmentMatches(row.name,bytes)?row.mime:null};
}

export async function readZohoMailbox(address:string,c:Credential,q:ZohoReadRequest,request:typeof fetch=fetch,cacheMetadata=false,textOnly=false){
 const metadataKey=createHash('sha256').update(JSON.stringify([address,c])).digest('hex');
 try{
 const token=await accessToken(c,request);
 const get=async(path:string)=>jsonResponse(await request(hosts[c.region][1]+path,{method:'GET',headers:{Accept:'application/json',Authorization:'Zoho-oauthtoken '+token},signal:AbortSignal.timeout(5000),cache:'no-store',redirect:'error'}));
 const cached=cacheMetadata?folderCache.get(metadataKey):undefined;
 let metadata=cached&&cached.until>Date.now()?cached:undefined;
 if(!metadata){const identity=verifyAccount(await get('/api/accounts'),address);
  if(!identity||identity.alias)return {ok:false as const,reason:'primary_required' as const};
  const folders=payload(await get('/api/accounts/'+identity.accountId+'/folders'));
  if(!Array.isArray(folders))throw Error('folders');
  metadata={accountId:identity.accountId,folders,until:Date.now()+300000};
  if(cacheMetadata){if(folderCache.size>=30)folderCache.clear();folderCache.set(metadataKey,metadata);}
 }
 const base='/api/accounts/'+metadata.accountId;
 const folders=metadata.folders;
 const folderName=q.folder==='inbox'?'Inbox':'Sent';
 const matching=folders.filter((f):f is Record<string,unknown>=>object(f)&&f.folderType===folderName&&f.path==='/'+folderName&&providerId(f.folderId));
 if(matching.length!==1)return {ok:false as const,reason:'folder_unavailable' as const};
 const folderId=String(matching[0].folderId);
 if(q.messageId){
  const v=payload(await get(base+'/folders/'+folderId+'/messages/'+q.messageId+'/content'));
  if(!object(v)||typeof v.content!=='string')throw Error('content');
  // HTML is untrusted transport data. It is never rendered directly into the admin document.
  const html=!textOnly&&v.content.length<=300000&&/<(?:html|body|div|p|table|span|img|h[1-6]|br|a|ul|ol|b|strong|i|em|font|center)\b/i.test(v.content)?v.content:null;
  const inlineImages=html?await inlineRasterImages(html,base+'/folders/'+folderId+'/messages/'+q.messageId,get,request,hosts[c.region][1],token):{};
  return {ok:true as const,kind:'message' as const,body:plainMail(v.content,24000),html,inlineImages,truncated:v.content.length>24000};
 }
 const params=new URLSearchParams({folderId,start:String(q.start),limit:String(zohoReadPageSize),status:q.filter,includeto:'true',includesent:String(q.folder==='sent')});if(q.threadId)params.set('threadId',q.threadId);
 const v=payload(await get(base+'/messages/view?'+params));
 if(!Array.isArray(v)||v.length>zohoReadPageSize)throw Error('list');
 const rows=v.map(m=>{if(!object(m)||!providerId(m.messageId)||m.folderId!==folderId)throw Error('message');return {id:m.messageId,subject:plainMail(m.subject,300)||'(No subject)',from:plainMail(m.fromAddress,254),sender:plainMail(m.sender,150),to:plainMail(m.toAddress,500),summary:plainMail(m.summary,400),date:typeof m.receivedTime==='string'&&/^\d{10,14}$/.test(m.receivedTime)?m.receivedTime:null,threadId:providerId(m.threadId)?m.threadId:null,attachment:m.hasAttachment==='1'||m.hasAttachment===true};});
 return {ok:true as const,kind:'list' as const,rows,hasMore:rows.length===zohoReadPageSize&&q.start<1001};
 }catch{return {ok:false as const,reason:'provider_unavailable' as const};}
}

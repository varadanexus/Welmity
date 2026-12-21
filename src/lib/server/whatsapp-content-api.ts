import {createHash} from 'node:crypto';
import {getMetadata,whatsappProviderProbeConfigured} from './whatsapp-provider-probe';
import {contentSid} from './whatsapp-operational-template-probe';
if(typeof window!=='undefined')throw Error('Server only');

const endpoint='https://content.twilio.com/v1/ContentAndApprovals';
type Env=Record<string,string|undefined>;
export class CatalogueError extends Error {}
function invalid():never{throw new CatalogueError('invalid_response')}
function object(v:unknown):Record<string,unknown>{
 return v && typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:invalid();
}
function text(v:unknown,max=256){
 if(v==null)return '';
 return typeof v==='string'&&v.length<=max&&!v.includes('\0')?v:invalid();
}
function date(v:unknown){
 const s=text(v,60);
 return !s?'':Number.isFinite(Date.parse(s))?new Date(s).toISOString():invalid();
}
function list(v:unknown):unknown[]{return v==null?[]:Array.isArray(v)&&v.length<=100?v:invalid()}
// Detect changes to media/button targets without storing or returning those targets.
export function fingerprint(value:unknown){
 const json=JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
  Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
 return createHash('sha256').update(json).digest('hex');
}
export function catalogueIdentity(env:Env=process.env){
 const account=env.WELMITY_TWILIO_ACCOUNT_SID?.trim().toLowerCase(),otp=contentSid(env.WELMITY_TWILIO_WHATSAPP_CONTENT_SID);
 if(!account||!/^ac[0-9a-f]{32}$/.test(account)||!otp)throw new CatalogueError('unavailable');
 return {binding:createHash('sha256').update(account).digest('hex'),account,otp};
}
function normalize(raw:unknown,identity:ReturnType<typeof catalogueIdentity>){
 const item=object(raw),sid=contentSid(item.sid);
 if(text(item.account_sid).toLowerCase()!==identity.account)throw new CatalogueError('account_mismatch');
 if(!sid)return invalid();
 const approval=item.approval_requests===null?{status:'unknown'}:object(item.approval_requests);
 const a='whatsapp' in approval?object(approval.whatsapp):approval;
 const status=text(a.status,40).toLowerCase(),category=text(a.category,48).toLowerCase()||'unknown';
 const name=text(item.friendly_name,512),language=text(item.language,32),types=object(item.types);
 const keys=Object.keys(types).sort();
 if(!name.trim()||!language||!keys.length||!/^[-a-z_]+$/.test(status)||!/^[-a-z_]+$/.test(category))return invalid();
 if(status==='approved'&&(category==='unknown'||!text(a.name,512).trim()))invalid();
 const isolated=sid===identity.otp||category==='authentication'||keys.some(k=>/authentication|otp/i.test(k))||/authentication|otp/i.test(text(a.content_type));
 const variables=new Set(Object.keys(object(item.variables??{})));
 const components=keys.map(kind=>{
  if(!/^[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(kind)||kind.length>80)return invalid();
  const c=object(types[kind]);
  for(const match of JSON.stringify(c).matchAll(/\{\{\s*([\w.-]+)\s*\}\}/g))variables.add(match[1]);
  const supported=['twilio/text','twilio/media','twilio/quick-reply','twilio/call-to-action','twilio/card','whatsapp/card'].includes(kind);
  if(!supported)return {kind,supported,header:'',body:'',footer:'',media:0,buttons:[]};
  const body=text(c.body,16384);
  if(kind==='twilio/text'&&!body.trim())return invalid();
  const buttons=list(c.actions).map(value=>{
   const b=object(value);
   return {type:text(b.type,64)||(kind==='twilio/quick-reply'?'Quick reply':''),title:text(b.title??b.label)};
  });
  const media=list(c.media),path=typeof media[0]==='string'?media[0].split(/[?#]/)[0]:'';
  const mediaKind=/\.(mp4|3gp)$/i.test(path)?'video':/\.pdf$/i.test(path)?'document':/\.(jpg|jpeg|png)$/i.test(path)?'image':'';
  return {kind,supported,header:text(c.header_text??c.header??c.title,1024),body,footer:text(c.footer??c.subtitle,1024),media:media.length,...(mediaKind&&{mediaKind}),buttons};
 });
 if([...variables].some(k=>!/^[-\w.]{1,100}$/.test(k)))return invalid();
 const snapshot={name,language,category,status,isolated,whatsappName:text(a.name,512),approvedType:text(a.content_type,80),
  reason:isolated?'':text(a.rejection_reason||a.pause_reason||a.suspension_reason,4096),
  created:date(item.date_created),updated:date(item.date_updated),componentDigest:fingerprint(types),
  components:isolated?[]:components,variables:isolated?[]:[...variables].sort()};
 return {sid,snapshot};
}
export async function fetchCatalogue(env:Env=process.env,request:typeof fetch=fetch){
 const identity=catalogueIdentity(env);
 if(!whatsappProviderProbeConfigured(env))throw new CatalogueError('unavailable');
 const auth='Basic '+Buffer.from(`${env.WELMITY_TWILIO_API_KEY_SID!.trim()}:${env.WELMITY_TWILIO_API_KEY_SECRET!.trim()}`).toString('base64');
 const rows:ReturnType<typeof normalize>[]=[],seen=new Set<string>(),pages=new Set<string>();
 const deadline=AbortSignal.timeout(20000);
 async function metadata(url:string){
  const result=await getMetadata(url,auth,(arg,init)=>request(arg,{
   ...init,signal:AbortSignal.any([deadline,init!.signal!])
  }),{max:1048576,complete:true});
  if(!result.ok)throw new CatalogueError(result.status==='not_found'||result.status==='provider_error'?'unavailable':result.status);
  return result.value;
 }
 let url=endpoint+'?PageSize=50';
 for(let page=0;page<100;page++){
  if(pages.has(url))invalid();
  pages.add(url);
  const {contents,meta}=await metadata(url),paging=object(meta),next=paging.next_page_url;
  if(paging.key!=null&&paging.key!=='contents')invalid();
  if(paging.page!=null&&paging.page!==page)invalid();
  if(!Array.isArray(contents)||contents.length>50||(!contents.length&&(next!==null||page>0)))invalid();
  for(const item of contents){
   const row=normalize(item,identity);
   if(seen.has(row.sid))throw new CatalogueError('duplicate');
   seen.add(row.sid);rows.push(row);
  }
  if(next===null){
   // An empty list has no account_sid. Use the existing configured SID only for identity,
   // never to populate the catalogue, expose OTP data, or change authentication state.
   if(!rows.length){
    const proof=await metadata(`https://content.twilio.com/v1/Content/${identity.otp}/ApprovalRequests`);
    if(text(proof.account_sid).toLowerCase()!==identity.account||contentSid(proof.sid)!==identity.otp)
     throw new CatalogueError('account_mismatch');
   }
   return rows;
  }
  const link=text(next,4096);
  if(!link.startsWith(endpoint+'?')||!URL.canParse(link)||!new URL(link).searchParams.get('PageToken'))invalid();
  url=link;
 }
 throw new CatalogueError('limit');
}
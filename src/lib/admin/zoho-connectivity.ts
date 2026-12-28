// SERVER ONLY: imported exclusively by the authenticated admin route. Never expose credentials.
import {createHash,createCipheriv,createDecipheriv,randomBytes,hkdfSync} from 'node:crypto';
import {cleanRich} from './mail-rich';
import {formattedMail} from './mail-composer-format.mjs';
type Region='in'|'com'|'eu';
type Credential={region:Region;clientId:string;clientSecret:string;refreshToken:string;delegation?:{parent:string;alias:boolean}};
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
function mailId(value:unknown){
 const s=typeof value==='string'?value.trim().toLowerCase():'';
 return s.length<=254&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z0-9-]+$/.test(s)?s:'';
}
export const mailScopes=['ZohoMail.accounts.READ','ZohoMail.folders.READ','ZohoMail.messages.READ','ZohoMail.messages.CREATE','ZohoMail.messages.UPDATE'];
export class ZohoFailure extends Error{}
const yes=(v:unknown)=>v===true||v==='true';
const no=(v:unknown)=>v===false||v==='false';
function accountNumber(v:unknown){
 const id=typeof v==='string'?v:typeof v==='number'&&Number.isSafeInteger(v)?String(v):'';
 return /^[1-9]\d{0,31}$/.test(id)?id:'';
}
function accountRows(data:unknown){
 if(!object(data)||!object(data.status)||!['200',200].includes(data.status.code as string|number))return [];
 const rows:unknown[]=Array.isArray(data.data)?data.data:[data.data];
 return rows.filter(object);
}
function activeAccount(a:Record<string,unknown>){
 return a.type==='ZOHO_ACCOUNT'&&[a.enabled,a.status].every(v=>v===undefined||yes(v))&&
  (a.mailboxStatus===undefined?yes(a.enabled)&&yes(a.status):String(a.mailboxStatus).toLowerCase()==='enabled');
}
// Login and default sender metadata are not proof of a delivery address.
// Group only within a native Mail account. Overlapping role flags do not
// invalidate other addresses or entitle an alias to the entire inbox.
function confirmed(rows:Record<string,unknown>[]){
 const mailbox=new Set<string>(),preferred=new Set<string>(),primary=new Set<string>();
 const verified=new Set<string>(),aliases=new Set<string>(),denied=new Set<string>();
 for(const a of rows){
  const box=mailId(a.mailboxAddress),main=mailId(a.primaryEmailAddress);
  if(box)mailbox.add(box);if(main)preferred.add(main);
  for(const e of Array.isArray(a.emailAddress)?a.emailAddress:[a.emailAddress]){
   if(!object(e))continue;
   const id=mailId(e.mailId);if(!id)continue;
   if(no(e.isConfirmed))denied.add(id);
   if(!yes(e.isConfirmed))continue;
   verified.add(id);
   if(yes(e.isAlias))aliases.add(id);
   if(yes(e.isPrimary))primary.add(id);
  }
 }
 const valid=(id:string)=>verified.has(id)&&!denied.has(id);
 const unique=(set:Set<string>)=>{const ids=[...set].filter(valid);return ids.length===1?ids[0]:'';};
 const box=unique(mailbox),main=unique(preferred);
 const direct=new Set([...primary].filter(id=>!aliases.has(id)));
 // A default sender alone never promotes an alias to whole-mailbox access.
 const overlap=unique(primary);
 const corroborated=overlap&&overlap===main&&(!mailbox.size||box===overlap)?overlap:'';
 const canonical=[box,main,unique(direct)].find(id=>id&&!aliases.has(id)&&(primary.has(id)||!direct.size))??corroborated;
 const addresses=[...verified].filter(id=>valid(id)&&corporate(id)&&(id===canonical||aliases.has(id)||primary.has(id)||mailbox.has(id)||preferred.has(id)));
 return {canonical,addresses,denied};
}
function identities(data:unknown){
 const groups=new Map<string,Record<string,unknown>[]>();
 for(const a of accountRows(data)){
  const id=accountNumber(a.accountId);if(!id||!activeAccount(a))continue;
  const rows=groups.get(id)??[];rows.push(a);groups.set(id,rows);
 }
 return [...groups].map(([accountId,rows])=>({accountId,...confirmed(rows)}));
}
export function verifyAccount(data:unknown,address:string,onMismatch?:(actual:string)=>void){
 const expected=mailId(address),accounts=identities(data);
 const matches=accounts.filter(a=>a.addresses.includes(expected));
 if(!matches.length&&accounts.length===1&&accounts[0].canonical)onMismatch?.(accounts[0].canonical);
 if(matches.length!==1)return null;
 const match=matches[0];
 const aliases=match.addresses.filter(id=>id!==match.canonical&&id!==expected&&!accounts.some(other=>other!==match&&other.addresses.includes(id)));
 const addresses=match.addresses.filter(id=>!accounts.some(other=>other!==match&&other.addresses.includes(id)));
 return {accountId:match.accountId,canonical:addresses.includes(match.canonical)?match.canonical:'',alias:expected!==match.canonical,aliases,addresses};
}
// Never pass through provider response text, authorization headers or request URLs.
async function provider(stage:string,response:Promise<Response>,scope?:string){
 const r=await response.catch((e:unknown)=>{throw new ZohoFailure(stage+(e instanceof Error&&['AbortError','TimeoutError'].includes(e.name)?': request timed out.':': could not reach Zoho securely.'));});
 const value=await jsonResponse(r,true).catch(()=>null);
 const v=object(value)?value:{};
 const status=object(v.status)?v.status:{};
 const code=Number(status.code),failed=!r.ok||!!v.error||scope!==undefined&&code!==200;
 if(!failed&&object(value))return value;
 const reason=[v.error,v.error_description,status.description,object(v.data)?v.data.errorCode:null].filter(x=>typeof x==='string').join(' ').toLowerCase();
 const label=stage+' (HTTP '+r.status+(Number.isInteger(code)&&code>=100&&code<=599&&code!==r.status?', Zoho '+code:'')+'): ';
 const message=/scope/.test(reason)?'permission denied. Reauthorize '+(scope??'the requested Mail scopes')+'.':
 /invalid_client|invalid_secret/.test(reason)?'check the Zoho India server client ID and secret.':
 /redirect/.test(reason)?'the registered callback URI does not match.':
 /invalid_code|invalid_grant|code_verifier/.test(reason)?'the grant expired or was rejected. Reconnect with fresh consent.':
 /too many|throttl/.test(reason)||code===429?'Zoho rate limit reached. Wait before retrying.':
 r.status===401||code===401||/invalid.*token/.test(reason)?'Zoho rejected the token. Check the data centre and '+(scope??'authorization')+'.':
 r.status===403||code===403?'access denied. Check the Zoho organization API policy and '+(scope??'client permissions')+'.':
 !object(value)?'empty, oversized or invalid JSON response.':scope&&!status.code?'missing Mail response status.':'Zoho rejected the request.';
 throw new ZohoFailure(label+message);
}
async function discover(host:string,token:string,request:typeof fetch,address:string){
 const get=(suffix:string)=>provider(suffix?'Mail account details':'Mail account discovery',request(host+'/api/accounts'+suffix,{headers:{Accept:'application/json',Authorization:'Zoho-oauthtoken '+token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)}),mailScopes[0]);
 const list=await get(''),rows=accountRows(list);
 if(!rows.length)throw new ZohoFailure(Array.isArray(list.data)?'Zoho returned no Mail accounts. Check mailbox provisioning in Zoho India.':'Mail account discovery: missing account data.');
 const accounts=identities(list);
 if(accounts.filter(a=>a.addresses.includes(address)).length>1)throw new ZohoFailure('More than one Zoho Mail account confirms the requested address. No connection was changed.');
 if(verifyAccount(list,address))return list;
 const candidates=rows.filter(a=>(a.type===undefined||a.type==='ZOHO_ACCOUNT')&&accountNumber(a.accountId)&&!no(a.enabled)&&!no(a.status)&&(a.mailboxStatus===undefined||String(a.mailboxStatus).toLowerCase()==='enabled'));
 if(!candidates.length)throw new ZohoFailure(rows.some(a=>a.type==='ZOHO_ACCOUNT')?'Zoho returned a disabled mailbox or an invalid account ID.':'No native Zoho Mail account was returned. External IMAP accounts cannot verify ownership.');
 // Only follow a single account ID supplied by this user's Mail API, never a URI or user input.
 if(candidates.length===1){
  const a=candidates[0],id=accountNumber(a.accountId);
  const entries=Array.isArray(a.emailAddress)?a.emailAddress:[a.emailAddress];
  if(entries.some(e=>object(e)&&mailId(e.mailId)===address&&no(e.isConfirmed)))throw new ZohoFailure('Zoho marks the requested address as unconfirmed. Verify it in Zoho Mail first.');
  const details=accountRows(await get('/'+id));
  if(details.length!==1||accountNumber(details[0].accountId)!==id)throw new ZohoFailure('Mail account details did not match the authenticated account ID.');
  const detail={...a,...details[0]};
  if(!activeAccount(detail))throw new ZohoFailure('Zoho did not return an enabled native mailbox in account details.');
  const ids=confirmed([a,detail]);
  if(ids.denied.has(address))throw new ZohoFailure('Zoho has not confirmed the requested address. Verify it in Zoho Mail first.');
  if(!ids.addresses.length&&!ids.canonical)throw new ZohoFailure('Mail account details contain no confirmed primary address or alias. Check address verification in Zoho Mail.');
  return {status:list.status,data:[a,detail]};
 }
 return list;
}
type Cached={token:string;until:number};const cache=new Map<string,Cached>();const pending=new Map<string,Promise<string>>();
async function jsonResponse(r:Response,includeFailure=false):Promise<unknown>{if((!includeFailure&&!r.ok)||!r.body)throw Error('provider');const reader=r.body.getReader();let size=0;const chunks:Uint8Array[]=[];try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>2097152)throw Error('response');chunks.push(next.value);}return JSON.parse(Buffer.concat(chunks).toString('utf8'),(key:string,value:unknown,context?:{source?:string})=>{
 if((/^(accountId|messageId|attachmentId|threadId|folderId)$/.test(key))&&typeof value==='number'&&context?.source&&/^\d{1,32}$/.test(context.source))return context.source;
 return value;
});}finally{await reader.cancel().catch(()=>{});}}
async function accessToken(c:Credential,request:typeof fetch){const key=createHash('sha256').update(JSON.stringify([c.region,c.clientId,c.clientSecret,c.refreshToken])).digest('hex');const cached=cache.get(key);if(cached&&cached.until>Date.now())return cached.token;const existing=pending.get(key);if(existing)return existing;
 const task=(async()=>{const r=await request(hosts[c.region][0]+'/oauth/v2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:c.clientId,client_secret:c.clientSecret,refresh_token:c.refreshToken,grant_type:'refresh_token'}),signal:AbortSignal.timeout(5000),cache:'no-store',redirect:'error'});const v=await provider('OAuth refresh',Promise.resolve(r));if(!object(v)||!secret(v.access_token)||typeof v.expires_in!=='number'||v.expires_in<60)throw Error('oauth');if(cache.size>=30)cache.clear();cache.set(key,{token:v.access_token,until:Date.now()+Math.min(2700,v.expires_in-30)*1000});return v.access_token;})();pending.set(key,task);try{return await task;}finally{pending.delete(key);}}
export async function probeZoho(address:string,c:Credential,request:typeof fetch=fetch):Promise<'verified_primary'|'verified_alias'|'identity_mismatch'|'provider_unavailable'>{try{const token=await accessToken(c,request);const r=await request(hosts[c.region][1]+'/api/accounts',{method:'GET',headers:{Accept:'application/json',Authorization:'Zoho-oauthtoken '+token},signal:AbortSignal.timeout(5000),cache:'no-store',redirect:'error'});const v=await jsonResponse(r);const matched=verifyAccount(v,address);return matched?(matched.alias?'verified_alias':'verified_primary'):'identity_mismatch';}catch{return 'provider_unavailable';}}
// Separate opt-in read grant; preserve the original account verification credentials.
export const zohoReadConfig=()=>parseZohoConfig(process.env.WELMITY_ZOHO_READ_CONNECTIONS_JSON);
export const zohoReadEnabled=()=>zohoEnabled()&&process.env.WELMITY_ZOHO_READ_ENABLED==='true';
export const zohoReadPageSize=20;
// Send authorization is separate from account and inbox access.
export const zohoSendConfig=()=>parseZohoConfig(process.env.WELMITY_ZOHO_SEND_CONNECTIONS_JSON);
export const zohoSendEnabled=()=>zohoEnabled()&&process.env.WELMITY_ZOHO_SEND_ENABLED==='true';
export type MailCredentials={account?:Credential;read?:Credential;send?:Credential};
export function configuredMail(address:string):MailCredentials{
 return {account:zohoConfig().get(address),read:zohoReadConfig().get(address),send:zohoSendConfig().get(address)};
}
export function zohoServerClient(){
 const clientId=process.env.WELMITY_ZOHO_OAUTH_CLIENT_ID,clientSecret=process.env.WELMITY_ZOHO_OAUTH_CLIENT_SECRET;
 return secret(clientId)&&secret(clientSecret)?{region:'in' as const,clientId,clientSecret}:null;
}
function clients(){const c=zohoServerClient();return [...(c?[{...c,refreshToken:''}]:[]),...zohoConfig().values(),...zohoReadConfig().values(),...zohoSendConfig().values()];}
const keyFor=(c:Credential,id:string)=>Buffer.from(hkdfSync('sha256',c.clientSecret,id,'welmity/mail/refresh/v1',32));
export function unsealMail(id:string,sealed:string):MailCredentials{
 const data=Buffer.from(sealed,'base64');
 for(const c of clients())try{
  const decipher=createDecipheriv('aes-256-gcm',keyFor(c,id),data.subarray(0,12));
  decipher.setAuthTag(data.subarray(12,28));
  const token=Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString();
  if(secret(token)){const linked={...c,refreshToken:token};return {account:linked,read:linked,send:linked};}
 }catch{/* Different configured client. */}
 return {};
}
export const zohoRedirect='https://www.welmity.com/api/zoho/callback';
export async function linkZoho(id:string,code:string,verifier:string,request:typeof fetch){
 const client=zohoServerClient();if(!client||!secret(code))throw Error('Grant unavailable');
 const c={...client,refreshToken:''};
 const v=await provider('OAuth exchange',request(hosts.in[0]+'/oauth/v2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:c.clientId,client_secret:c.clientSecret,code,code_verifier:verifier,redirect_uri:zohoRedirect,grant_type:'authorization_code'}),signal:AbortSignal.timeout(6000),redirect:'error',cache:'no-store'}));
 if(!secret(v.access_token))throw new ZohoFailure('OAuth exchange: Zoho returned no usable access token.');
 if(!secret(v.refresh_token))throw new ZohoFailure('OAuth exchange: missing offline refresh token. Retry consent with offline access.');
 if(v.scope!==undefined){
  const granted=new Set((Array.isArray(v.scope)?v.scope.join(' '):String(v.scope)).split(/[\s,]+/));
  const missing=mailScopes.filter(k=>!granted.has(k)&&!granted.has(k.replace(/\.[A-Z]+$/,'.ALL')));
  if(missing.length)throw new ZohoFailure('OAuth exchange: missing permissions: '+missing.join(', ')+'. Reauthorize the Mail scopes.');
 }
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',keyFor(c,id),iv);
 const bytes=Buffer.concat([cipher.update(v.refresh_token),cipher.final()]);
 return {sealed:Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64'),access:v.access_token};
}
export async function inspectZoho(address:string,credentials:MailCredentials,request:typeof fetch,onMismatch?:(actual:string)=>void,access?:string){
 let failure:ZohoFailure|undefined;
 const identities=new Map<string,Promise<ReturnType<typeof verifyAccount>>>();
 const check=async(c?:Credential)=>{
  if(!c)return null;
  const key=JSON.stringify(c);
  if(!identities.has(key))identities.set(key,(async()=>{
   const token=access??await accessToken(c,request);
   return verifyAccount(await discover(hosts[c.region][1],token,request,address),address,onMismatch);
  })().catch((e:unknown)=>{failure=e instanceof ZohoFailure?e:new ZohoFailure('Zoho token refresh or account lookup failed. Retry authorization.');return null;}));
  return identities.get(key)!;
 };
 const account=await check(credentials.account),reader=zohoReadEnabled()?await check(credentials.read):null,sender=zohoSendEnabled()?await check(credentials.send):null;
 const identity=account??reader??sender;
 if(!identity&&failure)throw failure;
 const same=(i:typeof identity)=>!!identity&&!!i&&i.accountId===identity.accountId&&i.alias===identity.alias;
 let read=!zohoReadEnabled()?'disabled':!credentials.read?'not configured':'unavailable';
 if(same(reader)&&reader&&credentials.read)try{
  const c=credentials.read,token=access??await accessToken(c,request),base=hosts[c.region][1]+'/api/accounts/'+reader.accountId;
  const get=async(path:string,stage:string,scope:string)=>(await provider(stage,request(base+path,{headers:{Authorization:'Zoho-oauthtoken '+token},signal:AbortSignal.timeout(5000),cache:'no-store',redirect:'error'}),scope)).data;
  const folders=await get('/folders','Mail folder lookup',mailScopes[1]);
  const inbox=Array.isArray(folders)&&folders.find(x=>x?.folderType==='Inbox'&&x.path==='/Inbox'&&providerId(x.folderId));
  if(!inbox)read='Zoho did not return an accessible Inbox folder.';
  else read=Array.isArray(await get('/messages/view?limit=1&folderId='+inbox.folderId,'Inbox read check',mailScopes[2]))?'verified':'Zoho returned an invalid Inbox message list.';
 }catch(e){read=e instanceof ZohoFailure?e.message:'Inbox read check failed during token refresh.';}
 if(identity&&[account,reader,sender].some(i=>i&&i.accountId!==identity.accountId))throw new ZohoFailure('Mail credentials resolve to different Zoho accounts. No connection was changed.');
 const providerKey=identity?createHash('sha256').update('zoho-mail:'+identity.accountId).digest('hex'):undefined;
 return {providerKey,primary:identity?.canonical??'',addresses:identity?.addresses??[],identity:identity?identity.alias?'alias':'primary':'unverified',aliases:identity?.aliases??[],read,send:!zohoSendEnabled()?'disabled':!credentials.send?'not configured':same(sender)?'connected':'unavailable'};
}

function scopedIdentity(data:unknown,address:string,c:Credential){
 const identity=verifyAccount(data,address),scope=c.delegation;
 if(!scope)return identity;
 const parent=verifyAccount(data,scope.parent);
 // The OAuth binding can itself be an alias. Both addresses must resolve
 // independently to the same unique native account, not just the same domain.
 if(!identity||!parent||parent.accountId!==identity.accountId||identity.alias!==scope.alias)return null;
 return identity;
}
// An alias has no separate folder. Match structured address fields only,
// never display names, summaries, quoted bodies or a thread-level match.
function visibleMail(row:unknown,c:Credential,address:string,folder:'inbox'|'sent',trash=false){

 if(!object(row))return false;
 const matches=(v:unknown)=>{
  if(typeof v!=='string'||v.length>32000)return false;
  const normalized=v.replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&quot;/gi,'"').replace(/&amp;/gi,'&');
  let quoted=false,start=0,found=false;
  for(let i=0;i<=normalized.length;i++){
   const ch=normalized[i];
   if(ch==='\\'&&quoted){i++;continue;}
   if(ch==='"')quoted=!quoted;
   if(!quoted&&(i===normalized.length||ch===','||ch===';')){
    const s=normalized.slice(start,i).trim().toLowerCase();start=i+1;
    const mailbox=/^(?:"(?:[^"\\]|\\.)*"|[^<>"@]*)\s*<([^<>]+)>$/.exec(s);
    if((mailbox?.[1]??s)===address)found=true;
   }
  }
  return !quoted&&found;
 };
 const received=matches(row.toAddress)||matches(row.ccAddress),sent=matches(row.fromAddress);
 return trash?received||sent:folder==='sent'?sent:received;
}
function checkDetails(data:unknown,id:string,folderId:string,c:Credential,address:string,folder:'inbox'|'sent',trash=false){
 if(!object(data)||data.messageId!==id||String(data.folderId)!==folderId||!visibleMail(data,c,address,folder,trash))throw Error('Message unavailable');
}
export async function mailboxOperation(address:string,c:Credential,request:typeof fetch,folder:'inbox'|'sent',op:string,message:string,start:number){
 const token=await accessToken(c,request),host=hosts[c.region][1],headers={Authorization:'Zoho-oauthtoken '+token,'Content-Type':'application/json'};
 const get=async(path:string)=>jsonResponse(await request(host+path,{headers,signal:AbortSignal.timeout(5500),cache:'no-store',redirect:'error'}));
 const identity=scopedIdentity(await discover(hosts[c.region][1],token,request,address),address,c);if(!identity||identity.alias&&!c.delegation)throw Error('Primary required');
 const base='/api/accounts/'+identity.accountId,folders=payload(await get(base+'/folders'));
 function resolve(name:string){
  if(!Array.isArray(folders))throw Error('Folders');
  const rows=folders.filter(f=>object(f)&&f.folderType===name&&f.path==='/'+name&&providerId(f.folderId));
  if(rows.length!==1)throw Error('Folder');return String(rows[0].folderId);
 }
 const original=resolve(folder==='inbox'?'Inbox':'Sent');
 const folderId=op==='trashList'||op==='restoreTrash'||op==='trashBody'?resolve('Trash'):original;
 if(['starred','archiveList','trashList'].includes(op)){
  const options=new URLSearchParams({folderId,start:String(start),limit:'20',includesent:String(folder!=='inbox'||op==='trashList'),includeto:'true'});
  if(op==='starred')options.set('flagid','2');if(op==='archiveList')options.set('includearchive','true');
  const rows=payload(await get(base+'/messages/view?'+options));if(!Array.isArray(rows)||rows.length>20)throw Error('List');
  const visible=new Set<string>();
  if(op==='archiveList'&&rows.length){
   // Active mail is a subsequence of the combined, newest-first listing.
   // Page back far enough to cover the complete prefix, not just this offset.
   options.set('includearchive','false');options.set('limit','200');
   for(let offset=1;offset<start+rows.length;offset+=200){
    options.set('start',String(offset));
    const active=payload(await get(base+'/messages/view?'+options));
    if(!Array.isArray(active))throw Error('Archive');
    for(const x of active){if(!object(x)||!providerId(x.messageId)||x.folderId!==folderId)throw Error('Archive');visible.add(x.messageId)}
    if(active.length<200)break;
   }
  }
  return {more:rows.length===20,rows:rows.filter(x=>object(x)&&providerId(x.messageId)&&x.folderId===folderId&&visibleMail(x,c,address,folder,op==='trashList')&&!visible.has(x.messageId)&&(op!=='starred'||x.flagid==='important'||String(x.flagid)==='2')).map(x=>({id:String(x.messageId),subject:plainMail(x.subject,200),from:plainMail(x.fromAddress,254),archived:op==='archiveList'}))};
 }
 if(!providerId(message))throw Error('Message');
 const path=base+'/folders/'+folderId+'/messages/'+message;
 const detail=payload(await get(path+'/details'));
 checkDetails(detail,message,folderId,c,address,folder,op==='trashBody'||op==='restoreTrash');
 if(op==='body'||op==='trashBody'){
  const data=payload(await get(path+'/content'));if(!object(data)||typeof data.content!=='string')throw Error('Content');
  return {body:plainMail(data.content,24000)};
 }
 const modes:Record<string,string>={star:'setFlag',unstar:'setFlag',read:'markAsRead',unread:'markAsUnread',archive:'archiveMails',unarchive:'unArchiveMails',trash:'moveMessage',restoreTrash:'moveMessage'};
 if(!Object.hasOwn(modes,op))throw Error('Operation');
 const body={messageId:[message],mode:modes[op],...(op==='star'||op==='unstar'?{flagid:op==='star'?'important':'flag_not_set'}:{}),...(op==='trash'||op==='restoreTrash'?{folderId,isFolderSpecific:true,destfolderId:op==='trash'?resolve('Trash'):original}:{})};
 const v=await jsonResponse(await request(host+base+'/updatemessage',{method:'PUT',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(6500),cache:'no-store',redirect:'error'}));
 if(!object(v)||!object(v.status)||v.status.code!==200)throw Error('Change unconfirmed');
 return {ok:true};
}
export type ZohoSendInput={id:string;mailboxId:string;replyId:string|null;to:string;cc:string;bcc:string;subject:string;content:string;confirmed:true;format?:'formatted'|'html';schedule?:string};
export function validateZohoSend(v:unknown):ZohoSendInput|null{
 if(!object(v))return null;const keys=Object.keys(v).filter(k=>k!=='schedule').sort().join(',');if(keys!=='bcc,cc,confirmed,content,id,mailboxId,replyId,subject,to'&&(keys!=='bcc,cc,confirmed,content,format,id,mailboxId,replyId,subject,to'||v.format!=='formatted'))return null;
 const schedule=v.schedule;
 if(schedule!==undefined&&(typeof schedule!=='string'||v.replyId!==null||!Number.isFinite(Date.parse(schedule))||new Date(schedule).toISOString()!==schedule||Date.parse(schedule)<Date.now()+120000||Date.parse(schedule)>Date.now()+30*86400000))return null;
 const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
 const address=(s:string)=>s.length<=254&&/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(s);
 function recipients(x:unknown,required=false){if(typeof x!=='string'||x.length>4000||/[\u0000-\u001f\u007f]/.test(x))return null;if(!x.trim())return required?null:'';const list=x.split(',').map(s=>s.trim());if(!list.every(address))return null;return [...new Set(list)].join(',');}
 const to=recipients(v.to,true),cc=recipients(v.cc),bcc=recipients(v.bcc);
 if(!uuid(v.id)||!uuid(v.mailboxId)||!(v.replyId===null||providerId(v.replyId))||v.confirmed!==true||!to||cc===null||bcc===null||typeof v.subject!=='string'||!v.subject.trim()||v.subject.length>200||/[\u0000-\u001f\u007f]/.test(v.subject)||typeof v.content!=='string'||!v.content.trim()||v.content.length>12000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v.content))return null;
 return {id:v.id,mailboxId:v.mailboxId,replyId:v.replyId,to,cc,bcc,subject:v.subject.trim(),content:v.content,confirmed:true,...(typeof schedule==='string'?{schedule}:{}),...(v.format==='formatted'?{format:'formatted' as const}:{})};
}
// Stage ordinary (not inline) binary attachments under the verified sending account.
export const zohoOutgoingAttachmentsEnabled=()=>zohoSendEnabled()&&process.env.WELMITY_ZOHO_OUTGOING_ATTACHMENTS_ENABLED==='true';
export const zohoLocalAttachmentsEnabled=()=>zohoOutgoingAttachmentsEnabled()&&process.env.WELMITY_ZOHO_LOCAL_ATTACHMENTS_ENABLED==='true';
export type OutgoingZohoFile={name:string;mime:string;bytes:Buffer};
async function stageOutgoingFile(host:string,accountId:string,headers:Record<string,string>,file:OutgoingZohoFile,request:typeof fetch){
 if(!/^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,119}$/.test(file.name)||file.name.includes('..')||file.bytes.length<1||file.bytes.length>4194304||attachmentMime(file.name)!==file.mime||!attachmentMatches(file.name,file.bytes))throw Error('Invalid attachment.');
 const url=host+'/api/accounts/'+accountId+'/messages/attachments?'+new URLSearchParams({fileName:file.name,isInline:'false'});
 const value=await jsonResponse(await request(url,{method:'POST',headers:{...headers,'Content-Type':'application/octet-stream'},body:new Uint8Array(file.bytes),signal:AbortSignal.timeout(10000),redirect:'error',cache:'no-store'}));
 if(!object(value)||!object(value.status)||value.status.code!==200||!object(value.data))throw Error('Attachment upload not verified.');
 const {storeName,attachmentName,attachmentPath}=value.data;
 if(typeof storeName!=='string'||!/^\d{1,64}$/.test(storeName)||attachmentName!==file.name||typeof attachmentPath!=='string'||!attachmentPath.startsWith('/Mail/')||attachmentPath.length>512||/[\u0000-\u001f\u007f]/.test(attachmentPath)||attachmentPath.includes('..'))throw Error('Attachment reference not verified.');
 return {storeName,attachmentName,attachmentPath};
}

export async function sendZohoMail(address:string,c:Credential,d:ZohoSendInput,request:typeof fetch=fetch,files:OutgoingZohoFile[]=[],primaryOnly=false):Promise<'accepted'|'not_submitted'|'unknown'|'rejected'>{
 let submitted=false;
 try{const token=await accessToken(c,request),host=hosts[c.region][1];const headers={Accept:'application/json',Authorization:'Zoho-oauthtoken '+token};
 const identity=scopedIdentity(await discover(host,token,request,address),address,c);
 if(!identity||primaryOnly&&identity.alias)return 'not_submitted';
 const attachments:Awaited<ReturnType<typeof stageOutgoingFile>>[]=[];
 if(files.length){if(!zohoOutgoingAttachmentsEnabled()||files.length>3||files.reduce((n,f)=>n+f.bytes.length,0)>6*1024*1024||new Set(files.map(f=>f.name.toLowerCase())).size!==files.length)return 'not_submitted';attachments.push(...await Promise.all(files.map(file=>stageOutgoingFile(host,identity.accountId,headers,file,request))));}
 const params={fromAddress:address,toAddress:d.to,...(d.cc?{ccAddress:d.cc}:{}),...(d.bcc?{bccAddress:d.bcc}:{}),subject:d.subject,content:d.format==='formatted'?formattedMail(d.content):d.format==='html'?cleanRich(d.content):d.content,mailFormat:d.format?'html':'plaintext',encoding:'UTF-8',askReceipt:'no',...(d.replyId?{action:'reply'}:{}),...(attachments.length?{attachments}:{})};
  if(d.schedule){
   if(d.replyId||Date.parse(d.schedule)<=Date.now()+30000)return 'not_submitted';
   const ist=new Date(Date.parse(d.schedule)+19800000).toISOString();
   Object.assign(params,{isSchedule:true,scheduleType:6,timeZone:'GMT 5:30 (India Standard Time - Asia/Calcutta)',scheduleTime:`${ist.slice(5,7)}/${ist.slice(8,10)}/${ist.slice(0,4)} ${ist.slice(11,19)}`});
  }
  // Once submission starts, failures are ambiguous. Never retry a send automatically.
 submitted=true;
 const r=await request(host+'/api/accounts/'+identity.accountId+'/messages'+(d.replyId?'/'+d.replyId:''),{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(params),signal:AbortSignal.timeout(10000),redirect:'error',cache:'no-store'});
 if([400,401,403,404,413,422,429].includes(r.status))return 'rejected';
 const v=await jsonResponse(r);if(!object(v)||!object(v.status))return 'unknown';
 const status=Number(v.status.code);return status===200||status===201?'accepted':status>=400&&status<500?'rejected':'unknown';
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
 let remaining=1800000,attempts=0;const deadline=Date.now()+6500;
 for(const x of data.inline.slice(0,100)){
  if(attempts>=6||remaining<1024||Date.now()>=deadline)break;
  if(!object(x)||typeof x.cid!=='string'||x.cid.length>300||typeof x.attachmentName!=='string'||x.attachmentName.length>240||!Number.isFinite(Number(x.attachmentSize))||Number(x.attachmentSize)<=0||Number(x.attachmentSize)>Math.min(900000,remaining))continue;
  const keys=imageReferenceKeys(x.cid);const matched=keys.filter(k=>references.has(k));if(!matched.length||keys.some(k=>Object.hasOwn(result,k)))continue;
  attempts++;
  try{const params=new URLSearchParams({contentId:x.cid,fileName:x.attachmentName});const r=await request(host+path+'/inline?'+params,{method:'GET',headers:{Accept:'application/octet-stream',Authorization:'Zoho-oauthtoken '+token},signal:AbortSignal.timeout(Math.max(1,Math.min(3000,deadline-Date.now()))),cache:'no-store',redirect:'error'});if(!r.ok||!r.body)continue;
   const reader=r.body.getReader();let bytes=0;const chunks:Uint8Array[]=[];try{for(;;){const n=await reader.read();if(n.done)break;bytes+=n.value.byteLength;if(bytes>Math.min(900000,remaining))throw Error('image size');chunks.push(n.value);}}finally{await reader.cancel().catch(()=>{});}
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
const attachmentMax=18*1024*1024;
export function attachmentMime(name:string):string|null{return /\.pdf$/i.test(name)?'application/pdf':/\.png$/i.test(name)?'image/png':/\.jpe?g$/i.test(name)?'image/jpeg':null;}
export function attachmentName(name:string){return name.replace(/[\u0000-\u001f\u007f/\\]/g,'_').slice(0,240)||'attachment';}
export function attachmentMatches(name:string,bytes:Buffer){const mime=attachmentMime(name);return mime==='application/pdf'&&bytes.subarray(0,5).toString()==='%PDF-'||mime==='image/png'&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||mime==='image/jpeg'&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;}
export async function readZohoAttachment(address:string,c:Credential,q:AttachmentQuery,request:typeof fetch=fetch){
 if(!validateAttachmentQuery(q))throw Error('Invalid attachment reference.');
 const token=await accessToken(c,request),host=hosts[c.region][1];
 const headers={Authorization:'Zoho-oauthtoken '+token};
 const get=async(path:string)=>jsonResponse(await request(host+path,{method:'GET',headers:{...headers,Accept:'application/json'},signal:AbortSignal.timeout(5000),cache:'no-store',redirect:'error'}));
 // Account and folder are resolved server-side, never accepted from the browser.
 const identity=scopedIdentity(await discover(hosts[c.region][1],token,request,address),address,c);if(!identity||identity.alias&&!c.delegation)throw Error('Mailbox identity mismatch.');
 const base='/api/accounts/'+identity.accountId,folders=payload(await get(base+'/folders'));
 if(!Array.isArray(folders))throw Error('Folder unavailable.');const folderName=q.folder==='inbox'?'Inbox':'Sent';
 const matched=folders.filter((f):f is Record<string,unknown>=>object(f)&&f.folderType===folderName&&f.path==='/'+folderName&&providerId(f.folderId));if(matched.length!==1)throw Error('Folder unavailable.');
 const path=base+'/folders/'+String(matched[0].folderId)+'/messages/'+q.messageId;
 checkDetails(payload(await get(path+'/details')),q.messageId,String(matched[0].folderId),c,address,q.folder);
 const info=payload(await get(path+'/attachmentinfo?includeInline=false'));
 if(!object(info)||info.messageId!=null&&String(info.messageId)!==q.messageId||!Array.isArray(info.attachments)||info.attachments.length>100)throw Error('Attachment metadata unavailable.');
 const rows=info.attachments.map(x=>{if(!object(x)||!providerId(x.attachmentId)||typeof x.attachmentName!=='string'||!x.attachmentName||x.attachmentName.length>240||!Number.isSafeInteger(Number(x.attachmentSize))||Number(x.attachmentSize)<0)throw Error('Invalid attachment metadata.');const name=attachmentName(x.attachmentName);return {id:x.attachmentId,name,size:Number(x.attachmentSize),mime:attachmentMime(name)};});
 if(new Set(rows.map(x=>x.id)).size!==rows.length)throw Error('Ambiguous attachment metadata.');
 if(q.attachmentId===null)return {kind:'list' as const,rows};
 const row=rows.find(x=>x.id===q.attachmentId);if(!row||row.size<1||row.size>attachmentMax)throw Error('Attachment is missing, empty or exceeds 18 MiB.');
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
 if(!metadata){const identity=scopedIdentity(await discover(hosts[c.region][1],token,request,address),address,c);
  if(!identity||identity.alias&&!c.delegation)return {ok:false as const,reason:'primary_required' as const};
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
  checkDetails(payload(await get(base+'/folders/'+folderId+'/messages/'+q.messageId+'/details')),q.messageId,folderId,c,address,q.folder);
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
 return {ok:true as const,kind:'list' as const,rows:rows.filter((_,i)=>visibleMail(v[i],c,address,q.folder)),hasMore:rows.length===zohoReadPageSize&&q.start<1001};
 }catch{return {ok:false as const,reason:'provider_unavailable' as const};}
}

// The verified binding is checked by the caller before and after provider access.
// Cache only the folder catalogue. No message or attachment bytes in this map.
const resolving=new Map<string,Promise<{accountId:string;folders:unknown[];until:number}>>();
async function liveBox(address:string,c:Credential,request:typeof fetch){
 const token=await accessToken(c,request),host=hosts[c.region][1];
 const headers={Authorization:'Zoho-oauthtoken '+token,'Content-Type':'application/json'};
 const get=async(path:string)=>payload(await jsonResponse(await request(host+path,{headers,signal:AbortSignal.timeout(8500),cache:'no-store',redirect:'error'})));
 const k=createHash('sha256').update(JSON.stringify(['live',address,c,token])).digest('hex');
 let meta=folderCache.get(k);
 if(!meta||meta.until<=Date.now()){
  let task=resolving.get(k);
  if(!task){task=(async()=>{
   const identity=scopedIdentity(await discover(host,token,request,address),address,c);
   if(!identity||identity.alias&&!c.delegation)throw new ZohoFailure('Zoho could not verify this mailbox identity.');
   const folders=await get('/api/accounts/'+identity.accountId+'/folders').catch(()=>null);
   if(!Array.isArray(folders))throw new ZohoFailure('Zoho folder discovery failed. Refresh the mailbox.');
   return {accountId:identity.accountId,folders,until:Date.now()+120000};
  })();resolving.set(k,task)}
  try{meta=await task;if(folderCache.size>=60)folderCache.clear();folderCache.set(k,meta)}finally{resolving.delete(k)}
 }
 const folders=meta!.folders.filter(object);
 function folder(name:string){
  // Custom folders also report folderType=Inbox. Never select those by type.
  const matches=folders.filter(f=>String(f.folderType).toLowerCase()===name&&providerId(f.folderId)&&
   (name!=='inbox'||f.path==='/Inbox'));
  if(matches.length!==1&&name==='inbox')throw new ZohoFailure('Zoho did not return a unique /Inbox folder.');
  return matches.length===1?String(matches[0].folderId):'';
 }
 return {get,folder,base:'/api/accounts/'+meta!.accountId,host,headers,token};
}
export type LiveFolder='inbox'|'sent'|'trash'|'archive';
function messageRow(x:Record<string,unknown>,folder:LiveFolder){
 const decode=(v:unknown)=>String(v==='Not Provided'?'':v??'').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&quot;/gi,'"').replace(/&amp;/gi,'&').slice(0,4000);
 return {id:String(x.messageId),folder,subject:plainMail(x.subject,300)||'(No subject)',sender:plainMail(x.sender,150),from:decode(x.fromAddress),to:decode(x.toAddress),cc:decode(x.ccAddress),summary:plainMail(x.summary,400),date:Number(x.receivedTime||x.receivedtime||x.sentDateInGMT)||null,threadId:providerId(x.threadId)&&x.threadId!=='0'?x.threadId:null,count:Number(x.threadCount)||0,attachment:['true','1'].includes(String(x.hasAttachment)),unread:['0','unread'].includes(String(x.status)),star:['important','2'].includes(String(x.flagid))};
}
function belongs(x:unknown,f:LiveFolder,c:Credential,address:string){return visibleMail(x,c,address,f==='sent'?'sent':'inbox',f==='archive'||f==='trash')}
export async function liveList(address:string,c:Credential,request:typeof fetch,folders:LiveFolder[],view:string,start:number,filter:string,term:string,field:string,thread:string,trace=''){
 const box=await liveBox(address,c,request),limit=100;
 if(trace){
  const folderId=box.folder('inbox'),base=box.base+'/messages/',q=`view?folderId=${folderId}&start=1&limit=100&includeto=true&includesent=false&status=all`;
  const routes:Record<string,string>={active:q+'&includearchive=false',combined:q+'&includearchive=true',camel:q+'&includeArchive=true',only:q+'&isArchive=true',search:'search?includeto=true&limit=100&start=1&searchKey=is%3Aarchived&receivedTime='+Date.now(),all:'view?includeto=true&includearchive=true&limit=100&start=1'};
  if(box.folder('archive'))routes.dedicated=q.replace(folderId,box.folder('archive'))+'&includearchive=true';
  const stats:Record<string,unknown>={};
  for(const [k,path] of Object.entries(routes)){
   const data=await box.get(base+path).catch(()=>null);
   if(!Array.isArray(data)){stats[k]='unavailable';continue}
   const rows=data.filter(object).filter(x=>belongs(x,'inbox',c,address)),x=rows.find(x=>x.messageId===trace);
   stats[k]=[rows.length,!!x,x?.folderId===folderId,rows.filter(r=>r.folderId===folderId).length,x?Object.keys(x).filter(key=>/archiv/i.test(key)):[]];
  }
  const detail=await box.get(`${box.base}/folders/${folderId}/messages/${trace}/details`).catch(()=>null);
  if(object(detail)&&detail.messageId===trace&&belongs(detail,'inbox',c,address))stats.detail=[detail.folderId===folderId,detail.folderId===box.folder('archive'),Object.entries(detail).filter(([k,v])=>/archiv/i.test(k)&&/^(true|false|1|0)$/.test(String(v)))];
  return {rows:[],more:false,stats};
 }
 // A system Archive folder does not prove archiveMails moved the message.
 // In-place and moved mail may coexist. Keep the real folder for details.
 const sources=folders.filter(f=>f!=='archive'||!!box.folder('archive'));
 if(!sources.length)throw new ZohoFailure('In-place archives require access to the original Inbox or Sent folder.');
 const parts=await Promise.all(sources.map(async folder=>{
  const folderId=box.folder(folder);if(!folderId)throw new ZohoFailure('Could not resolve the authorized Zoho folder. Refresh Mail.');
  const args=new URLSearchParams({folderId,start:String(start),limit:String(limit),includeto:'true',includesent:String(folder!=='inbox'),status:filter});
  if(thread)args.set('threadId',thread);
  if(view==='starred')args.set('flagid','2');
  const archive=view==='archive'&&folder!=='archive';
  if(view==='archive'||view==='starred'||thread)args.set('includearchive','true');
  const search=!!term&&view!=='archive';
  const url=box.base+'/messages/';
  const read=async(params:URLSearchParams)=>{
   const rows=await box.get(url+'view?'+params).catch(()=>null);
   if(!Array.isArray(rows))throw new ZohoFailure(view==='archive'?`Zoho did not return the ${folder} ${params.get('includearchive')==='false'?'active':'archive-inclusive'} list. Retry Archive.`:'Zoho message retrieval failed. Refresh the folder to retry.');
   return rows;
  };
  const active=new Set<string>();
  // In-place archives stay in the original folder. Under identical date
  // ordering, removing archived mail can only move active rows earlier.
  // Compare IDs as opaque strings, never as sortable timestamps.
  async function compareActive(combined:unknown[],firstActive:unknown[]){
   if(!combined.length)return;
   const ids=(page:unknown[])=>page.map(x=>{
    if(!object(x)||!providerId(x.messageId)||String(x.folderId)!==folderId)throw new ZohoFailure('Zoho returned inconsistent archive metadata. Refresh Archive.');
    return x.messageId;
   });
   const combinedIds=ids(combined),wanted=new Set(combinedIds);
   const a=new URLSearchParams(args);a.set('includearchive','false');
   // Walk backward only until an active page crosses the combined page's
   // leading boundary. Active rows form a subsequence of the combined list.
   for(let end=start+limit-1;end>0;){
    const first=Math.max(1,end-limit+1);
    a.set('start',String(first));
    const page=ids(first===start?firstActive:await read(a));
    for(const id of page)if(wanted.has(id))active.add(id);
    if(active.size===wanted.size||page.some(id=>wanted.has(id))&&!wanted.has(page[0]))break;
    if(page.length&&page[0]===combinedIds[0])break;
    end=first-1;
   }
  }
  const key=new URLSearchParams({includeto:'true',searchKey:field+':'+term+'::in:'+folder+(folder==='trash'?'::inclspamtrash:true':''),start:String(start),limit:String(limit),receivedTime:String(Date.now())});
  const excluded=new URLSearchParams(args);excluded.set('includearchive','false');
  const [data,firstActive]=await Promise.all([search?box.get(url+'search?'+key):read(args),archive?read(excluded):Promise.resolve([])]);
  if(!Array.isArray(data)||data.some(x=>!object(x)||!providerId(x.messageId)||!providerId(x.folderId)))throw new ZohoFailure('Zoho returned an invalid message list.');
  if(archive&&data.some(x=>belongs(x,folder,c,address)))await compareActive(data,firstActive);
  const rows=data.filter(x=>object(x)&&providerId(x.messageId)&&String(x.folderId)===folderId&&belongs(x,folder,c,address)&&(!thread||x.threadId===thread)&&(!archive||!active.has(x.messageId))).map(x=>messageRow(x,folder)).filter(m=>(view!=='starred'||m.star)&&(filter==='all'||m.unread===(filter==='unread'))&&(view!=='archive'||!term||[m.from,m.to,m.subject,m.summary].join(' ').toLowerCase().includes(term.toLowerCase())));
  return {rows,more:data.length===limit};
 }));
 const combined=parts.flatMap(p=>p.rows);
 const rows=view==='archive'?[...new Map(combined.map(row=>[row.id,row])).values()]:combined;
 return {rows:rows.sort((a,b)=>((b.date??0)-(a.date??0))*(thread?-1:1)),more:parts.some(p=>p.more)};
}
// Share only concurrent metadata reads; each caller separately checks current
// authorization, message attribution and folder. Never retain resolved details.
const liveDetails=new Map<string,Promise<unknown>>();
export async function liveMessage(address:string,c:Credential,request:typeof fetch,folder:LiveFolder,message:string,op:string,attachment:string,destination:string){
 if(!providerId(message))throw Error('Message');
 const {get,folder:resolve,base,host,headers,token}=await liveBox(address,c,request),folderId=resolve(folder);
 if(!folderId)throw Error('Folder');
 const path=base+'/folders/'+folderId+'/messages/'+message;
 const key=createHash('sha256').update(JSON.stringify([address,token,path])).digest('hex');
 let job=liveDetails.get(key);if(!job){job=get(path+'/details').finally(()=>liveDetails.delete(key));liveDetails.set(key,job)}
 const detail=await job;
 if(!object(detail)||String(detail.messageId)!==message||String(detail.folderId)!==folderId||!belongs(detail,folder,c,address))throw Error('Identity');
 const row=messageRow(detail,folder);
 if(op==='body'){
  const data=await get(path+'/content');if(!object(data)||typeof data.content!=='string'||data.messageId!=null&&String(data.messageId)!==message)throw Error('Content');
  const html=data.content.length<=300000&&/<[a-z]+[\s>]/i.test(data.content)?data.content:null;
  return {kind:'body' as const,row,html,body:plainMail(data.content,48000),inlineImages:html?await inlineRasterImages(html,path,async p=>({status:{code:200},data:await get(p)}),request,host,token):{}};
 }
 if(op==='files'||op==='download'||op==='drive'){
  const info=await get(path+'/attachmentinfo?includeInline=false');
  if(!object(info)||String(info.messageId)!==message||!Array.isArray(info.attachments)||info.attachments.length>100)throw Error('Metadata');
  const rows=info.attachments.map(x=>{if(!object(x)||!providerId(x.attachmentId)||typeof x.attachmentName!=='string'||!Number.isSafeInteger(Number(x.attachmentSize)))throw Error('Attachment');const name=attachmentName(x.attachmentName);return {id:x.attachmentId,name,size:Number(x.attachmentSize),mime:attachmentMime(name)}});
  if(new Set(rows.map(f=>f.id)).size!==rows.length)throw Error('Ambiguous file metadata');
  if(op==='files')return {kind:'files' as const,rows};
  const file=rows.find(x=>x.id===attachment);if(!file||file.size<=0||file.size>attachmentMax||op==='drive'&&file.size>2097152)throw Error('Size');
  const response=await request(host+path+'/attachments/'+file.id,{headers:{Authorization:headers.Authorization,Accept:'application/octet-stream'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(28000)});
  if(!response.ok||!response.body)throw Error('Download');
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{for(;;){const n=await reader.read();if(n.done)break;size+=n.value.length;if(size>file.size)throw Error('Size');chunks.push(n.value)}}finally{await reader.cancel().catch(()=>{})}
  if(size!==file.size)throw Error('Size');const bytes=Buffer.concat(chunks);
  return {kind:'binary' as const,bytes,row:file,verifiedMime:attachmentMatches(file.name,bytes)?file.mime:null};
 }
 const modes:Record<string,string>={star:'setFlag',unstar:'setFlag',read:'markAsRead',unread:'markAsUnread',archive:'archiveMails',unarchive:'unArchiveMails',trash:'moveMessage',restoreTrash:'moveMessage'};
 if(!Object.hasOwn(modes,op))throw Error('Operation');
 const move=op==='trash'||op==='restoreTrash'||op==='unarchive'&&folder==='archive';
 const dest=move?resolve(op==='trash'?'trash':destination):'';if(move&&!dest)throw Error('Destination');
 const body={messageId:[message],mode:move?'moveMessage':modes[op],...(op==='star'||op==='unstar'?{flagid:op==='star'?'important':'flag_not_set'}:{}),...(move?{folderId,isFolderSpecific:true,destfolderId:dest}:{}),...(move&&op==='unarchive'?{isArchive:true}:{})};
 const archiving=op==='archive'||op==='unarchive';
 // Zoho requires JSON longs. Never round the provider's 19-digit decimal IDs.
 let wire=JSON.stringify(body);
 if(archiving){
  for(const id of move?[message,folderId,dest]:[message]){
   if(!/^[1-9]\d{0,18}$/.test(id)||BigInt(id)>BigInt('9223372036854775807'))throw new ZohoFailure('Invalid archive identifier. Refresh the folder.');
   wire=wire.replace(`"${id}"`,id);
  }
 }
 const v=await jsonResponse(await request(host+base+'/updatemessage',{method:'PUT',headers,body:wire,signal:AbortSignal.timeout(7500),cache:'no-store',redirect:'error'}));
 if(archiving&&(!object(v)||!object(v.status)||Number(v.status.code)!==200||!['success','ok'].includes(String(v.status.description).trim().toLowerCase())||v.error||v.errors))throw new ZohoFailure('Zoho did not confirm the archive change. Refresh before retrying.');
 if(!object(v)||!object(v.status)||Number(v.status.code)!==200)throw Error('Change');
 return {kind:'changed' as const};
}

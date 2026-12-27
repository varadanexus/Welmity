// Client memory only. No cookies, browser database, storage API, or message contents on disk.
export type MailFolder='inbox'|'sent';
export type MailFilter='all'|'read'|'unread';
export type MailMessage={id:string;replyProof?:string;subject:string;sender?:string;from:string;to:string;summary:string;date:string|null;threadId:string|null;attachment:boolean};
export type MailQuery={mailboxId:string;folder:MailFolder;start:number;filter:MailFilter;threadId:string|null};
export type MailContent={body:string;html:string|null;inlineImages:Record<string,string>;truncated:boolean};
export type MailList={rows:MailMessage[];hasMore:boolean;checkedAt:number};
export type MailView=MailQuery&{selectedId:string|null};
export const REFRESH_MS=120000;
const listKey=(q:MailQuery)=>JSON.stringify(['list',q.mailboxId,q.folder,q.start,q.filter,q.threadId]);
const bodyKey=(q:MailQuery,id:string)=>JSON.stringify(['body',q.mailboxId,q.folder,id]);
const fingerprint=(m:MailMessage)=>JSON.stringify([m.subject,m.sender,m.from,m.to,m.summary,m.date,m.attachment]);
export function createMailMemory(maxBytes=48*1024*1024){
 let scope:string|null=null,bytes=0;
 const entries=new Map<string,{value:MailList|MailContent;bytes:number}>();
 const views=new Map<MailFolder,MailView>();
 function clear(){scope=null;entries.clear();views.clear();bytes=0;}
 function bind(next:string|null){if(next!==scope){clear();scope=next;}}
 function valid(s:string|null){return !!s&&scope===s;}
 function drop(key:string){const e=entries.get(key);if(e){bytes-=e.bytes;entries.delete(key);}}
 function get<T extends MailList|MailContent>(s:string|null,key:string){if(!valid(s))return undefined;const e=entries.get(key);if(!e)return undefined;entries.delete(key);entries.set(key,e);return e.value as T;}
 function put(s:string|null,key:string,value:MailList|MailContent){if(!valid(s))return;const size=JSON.stringify(value).length*2+key.length*2;drop(key);if(size>maxBytes)return;while(bytes+size>maxBytes&&entries.size)drop(entries.keys().next().value!);entries.set(key,{value,bytes:size});bytes+=size;}
 function setList(s:string|null,q:MailQuery,value:MailList){if(!valid(s))return;const old=get<MailList>(s,listKey(q));if(old){const current=new Map(value.rows.map(m=>[m.id,m]));for(const m of old.rows){const next=current.get(m.id);if(!next||fingerprint(m)!==fingerprint(next))drop(bodyKey(q,m.id));}}put(s,listKey(q),value);}
 function invalidateSent(){for(const key of [...entries.keys()]){const k=JSON.parse(key);if(k[0]==='list'&&k[2]==='sent')drop(key);}views.delete('sent');}
 return {clear,bind,valid,invalidateSent,getList:(s:string|null,q:MailQuery)=>get<MailList>(s,listKey(q)),setList,getBody:(s:string|null,q:MailQuery,id:string)=>get<MailContent>(s,bodyKey(q,id)),setBody:(s:string|null,q:MailQuery,id:string,value:MailContent)=>put(s,bodyKey(q,id),value),getView:(s:string|null,folder:MailFolder)=>valid(s)?views.get(folder):undefined,setView:(s:string|null,v:MailView)=>{if(valid(s))views.set(v.folder,v);},size:()=>({entries:entries.size,bytes})};
}
// Survives component remounts during in-app navigation. Full reload/tab close discards it.
export const mailMemory=createMailMemory();
export const clearMailSession=()=>{mailMemory.clear();if(typeof window!=='undefined')window.dispatchEvent(new Event('mail-clear'));};
export const staleList=(v:MailList|undefined,now=Date.now())=>!v||now-v.checkedAt>=REFRESH_MS;

import type {SearchScope} from './amity-knowledge';
function readScope(value:unknown):SearchScope|undefined{
 if(!value||typeof value!=='object'||Array.isArray(value))return undefined;
 const source=value as Record<string,unknown>;const out:SearchScope={};
 for(const key of ['city','specialty','provider'] as const){const v=source[key];if(typeof v==='string'&&v.length<=160&&v===v.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,' ').trim()&&v)out[key]=v;}
 return out;
}
// AMITY_SESSION_V1 — browser-tab storage only, never a network payload.
export const CHAT_KEY='welmity.amity.chat.v1';
export type ChatEntry<T extends string>={id:number;role:'visitor'|'guide';text:string;topic?:T;draft?:string;scope?:SearchScope};
export type ChatSession<T extends string>={entries:ChatEntry<T>[];open:boolean;lastTopic:T};
type TabStore=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
// Public chat uses browser-tab storage when available, with temporary memory as a fallback.
// The singleton survives client-side page remounts but not a full document reload.
export function createMemoryChatStore():TabStore{
 const data=new Map<string,string>();
 return {getItem:key=>data.get(key)??null,setItem:(key,value)=>{data.set(key,value);},removeItem:key=>{data.delete(key);}};
}
export const publicChatMemory=createMemoryChatStore();
export function readChat<T extends string>(store:TabStore|null, fallback:ChatSession<T>, isTopic:(v:unknown)=>v is T, cleanDraft:(v:unknown)=>string|null):ChatSession<T>{
 try{
  const raw=store?.getItem(CHAT_KEY);if(!raw||raw.length>180000)return fallback;
  const value=JSON.parse(raw);if(!value||value.version!==1||typeof value.open!=='boolean'||!isTopic(value.lastTopic)||!Array.isArray(value.entries)||!value.entries.length||value.entries.length>40)return fallback;
  const entries:ChatEntry<T>[]=[];let previousId=-1;
  for(const e of value.entries){
   if(!e||!Number.isSafeInteger(e.id)||e.id<=previousId||e.id>Number.MAX_SAFE_INTEGER-100||!['visitor','guide'].includes(e.role)||typeof e.text!=='string'||!e.text.trim()||e.text.length>(e.role==='visitor'?240:2000))return fallback;
   if(e.topic!==undefined&&(e.role!=='guide'||!isTopic(e.topic)))return fallback;
   const draft=e.role==='guide'?cleanDraft(e.draft):null;
   entries.push({id:e.id,role:e.role,text:e.text,...(isTopic(e.topic)?{topic:e.topic}:{}),...(draft?{draft}:{}),...(e.role==='guide'&&readScope(e.scope)?{scope:readScope(e.scope)}:{})});previousId=e.id;
  }
  // Do not automatically resend a request interrupted by navigation or reload.
  if(entries[entries.length-1].role==='visitor')entries.push({id:previousId+1,role:'guide',text:'The previous reply was interrupted when you left or refreshed this page. Please send your question again if you still need help.'});
  return {entries:entries.slice(-40),open:value.open,lastTopic:value.lastTopic};
 }catch{return fallback;}
}
export function writeChat<T extends string>(store:TabStore|null,session:ChatSession<T>):boolean{
 try{if(!store)return false;store.setItem(CHAT_KEY,JSON.stringify({version:1,entries:session.entries.slice(-40),open:session.open,lastTopic:session.lastTopic}));return true;}catch{return false;}
}
export function clearChatStorage(store:TabStore|null):boolean{
 try{if(!store)return false;store.removeItem(CHAT_KEY);return true;}catch{return false;}
}

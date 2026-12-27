'use client';

type Entry={value:unknown;expires:number;loaded:number;pending?:Promise<unknown>;controller?:AbortController};
const entries=new Map<string,Entry>();
const MAX_AGE=45_000;
const MAX_ENTRIES=40;
// Authorization-dependent projections must never survive a role, term, scope or
// page revocation. Sensitive workspaces are always fetched from the server and
// are not retained in this process cache.
const policySensitive=(key:string)=>['media','seo','audit','users','roles','dashboard','email','whatsapp','document-management','administration'].includes(key.slice(key.lastIndexOf('|')+1));

export function workspaceCacheKey(actor:string,scope:string,permissions:string[],workspace:string,page:string){
 return [actor,scope,[...permissions].sort().join(','),workspace,page].join('|');
}
export function getWorkspaceCache<T>(key:string):{value:T;loaded:number}|undefined{
 if(policySensitive(key))return undefined;
 const entry=entries.get(key);if(entry?.pending)return undefined;if(!entry||entry.expires<=Date.now()){if(entry)removeWorkspaceCache(key);return undefined;}
 return {value:entry.value as T,loaded:entry.loaded};
}
export function setWorkspaceCache<T>(key:string,value:T){
 if(policySensitive(key))return;
 const now=Date.now();entries.set(key,{value,loaded:now,expires:now+MAX_AGE});
}
export function loadWorkspaceCache<T>(key:string,load:(signal:AbortSignal)=>Promise<T>,background=false):Promise<T>{
 if(policySensitive(key))return load(new AbortController().signal);
 const old=entries.get(key),now=Date.now();
 if(old?.pending)return old.pending as Promise<T>;
 if(background&&old&&old.expires>now){void refreshWorkspaceCache(key,load).catch(()=>{});return Promise.resolve(old.value as T);}
 return refreshWorkspaceCache(key,load);
}
async function refreshWorkspaceCache<T>(key:string,load:(signal:AbortSignal)=>Promise<T>):Promise<T>{
 const old=entries.get(key);old?.controller?.abort();
 while(entries.size>=MAX_ENTRIES)removeWorkspaceCache(entries.keys().next().value as string);
 const controller=new AbortController();const entry:Entry={value:undefined,expires:0,loaded:0,controller};entries.set(key,entry);
 entry.pending=load(controller.signal).then(value=>{if(entries.get(key)!==entry)throw new DOMException('Invalidated','AbortError');entry.value=value;entry.loaded=Date.now();entry.expires=entry.loaded+MAX_AGE;entry.pending=undefined;entry.controller=undefined;return value;}).catch(error=>{if(entries.get(key)===entry)entries.delete(key);throw error;});
 return entry.pending as Promise<T>;
}
export function removeWorkspaceCache(key:string){const entry=entries.get(key);entries.delete(key);entry?.controller?.abort();}
export function invalidateWorkspaceCache(match:(key:string)=>boolean){for(const key of [...entries.keys()])if(match(key))removeWorkspaceCache(key);}
export function clearWorkspaceCache(){for(const key of [...entries.keys()])removeWorkspaceCache(key);}
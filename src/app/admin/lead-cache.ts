'use client';
type Entry={controller:AbortController;value?:unknown;tag?:string;loaded?:number;until:number;pending?:Promise<unknown>;timer?:ReturnType<typeof setTimeout>};
const entries=new Map<string,Entry>();
const pageState=new Map<string,{filters:Record<string,string>;offset:number;scrollTop:number}>();
let scope='',verifiedAt=0;
export function pauseLeadReuse(){verifiedAt=0}
export const cacheKey=(actor:string,kind:string,query:string)=>`${actor}:${scope}:${kind}:${query}`;
function remove(key:string){const e=entries.get(key);entries.delete(key);clearTimeout(e?.timer);e?.controller.abort()}
export function invalidateLeadCache(actor:string,reference?:string){
 for(const k of entries.keys()){
  if(!k.startsWith(actor+':'))continue;
  if(reference&&k.includes(':detail:')&&!k.includes(':detail:'+reference+':'))continue;
  if(reference&&k.endsWith(':{"page":"leads-retention"}'))continue;
  remove(k);
 }
}
export function clearLeadSession(_actor?:string){scope='';verifiedAt=0;for(const k of entries.keys())remove(k);pageState.clear()}
export function bindLeadSession(id:string){if(scope!==id){clearLeadSession();scope=id}verifiedAt=Date.now()}
export function currentLeadScope(){return scope}
function deadline(data:unknown):number{
 if(!data||typeof data!=='object')return Infinity;
 let end=Infinity;
 for(const [key,value] of Object.entries(data)){
  if(value&&['contact_until','expires_at','remove_at'].includes(key))end=Math.min(end,Date.parse(String(value))||0);
  else if(typeof value==='object')end=Math.min(end,deadline(value));
 }
 return end;
}
// Only reuse fresh owner views. Delegated scopes must recheck assignment on each visit.
export function freshLeadPage<T>(key:string,owner:boolean,maxAge=45000):T|undefined{
 const entry=entries.get(key);
 if(owner&&scope&&Date.now()-verifiedAt<35000&&entry?.loaded&&entry.until>Date.now()&&Date.now()-entry.loaded<maxAge)return entry.value as T;
}
export async function queryLeadCache<T>(key:string,load:(signal:AbortSignal,tag?:string)=>Promise<{tag:string;data?:T;unchanged?:boolean}>):Promise<T>{
 const old=entries.get(key);
 if(old?.pending)return old.pending as Promise<T>;
 const fresh=old&&old.until>Date.now()?old:undefined;
 remove(key);
 if(entries.size>=32)remove(entries.keys().next().value!);
 const entry:Entry={controller:new AbortController(),until:fresh?.until??0,value:fresh?.value,loaded:fresh?.loaded};entries.set(key,entry);
 entry.pending=load(entry.controller.signal,fresh?.tag).then(result=>{
  if(entries.get(key)!==entry)throw new DOMException('Invalidated','AbortError');
  const value=result.unchanged&&fresh?.tag===result.tag?fresh?.value:result.data;
  if(!value||!result.tag)throw Error('Refresh the workspace.');
  entry.loaded=Date.now();entry.tag=result.tag;entry.value=value;entry.pending=undefined;entry.until=Math.min(Date.now()+45000,deadline(value));
  if(entry.until<=Date.now())throw Error('Data expired. Refresh the workspace.');
  entry.timer=setTimeout(()=>{if(entries.get(key)===entry)remove(key)},entry.until-Date.now());
  return value;
 }).catch(e=>{if(entries.get(key)===entry)remove(key);throw e});
 return entry.pending as Promise<T>;
}
export function getLeadPageState(actor:string,page:string,initial:Record<string,string>,offset=0){return pageState.get(`${actor}:${page}`)??{filters:initial,offset,scrollTop:0}}
export function setLeadPageState(actor:string,page:string,state:Partial<{filters:Record<string,string>;offset:number;scrollTop:number}>){
  const key=`${actor}:${page}`,old=pageState.get(key)??{filters:{},offset:0,scrollTop:0};pageState.set(key,{...old,...state});
}
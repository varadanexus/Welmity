import type {Request} from '../../lib/admin/intelligence';

export const searchHttp:Request=async(path,body,signal)=>{
 const r=await fetch('/api/welmity-admin'+path,{method:'POST',credentials:'same-origin',cache:'no-store',signal,headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});
 const json=r.headers.get('content-type')?.toLowerCase().includes('application/json');
 const value=json?await r.json().catch(()=>null):null;
 if(!r.ok||!value){
  const message=r.status===401?'Session expired. Sign in again.':r.status===403?'Access changed. Refresh the workspace.':r.status===429?'Request limit reached. Wait before retrying.':r.status>=500||!value?`Search service unavailable (HTTP ${r.status}). Refresh the view; check saved revisions before resubmitting.`:typeof value.error==='string'?value.error.slice(0,250):'Check the selected fields and try again.';
  throw Object.assign(Error(message),{status:r.status});
 }
 return value;
};

// Owned by the permission-keyed workspace, never a module singleton or persistent store.
export function searchSession(request:Request,drafts:Map<string,unknown>){
 const reads=new Map<string,{until:number;task:Promise<unknown>;controller:AbortController;users:number}>();
 let generation=0,writing:Promise<unknown>|undefined;
 const clear=()=>{generation++;for(const read of reads.values())read.controller.abort();reads.clear()};
 const call:Request=async(path,body,signal)=>{
  if(writing)await writing.catch(()=>undefined);
  const {fresh,...args}=body;
  const send=(abort?:AbortSignal)=>request(path,args,abort).catch(error=>{if(error.status===401||error.status===403){clear();drafts.clear();window.dispatchEvent(new Event('search-access-lost'))}throw error});
  if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
  if(body.page==='search-performance'&&body.op==='list')return send(signal);
  if(body.op!=='list'){
   if(['history','export','inspect','preview'].includes(String(body.op)))return send(signal);
   if(writing)throw Error('A save is in progress. Please wait.');
   writing=send();
   try{
    const value=await writing;clear();
    if(body.op==='write'){
     const scope=body.page==='search-international'?body.page+':'+String(body.lang):String(body.page);
     for(const key of drafts.keys())if(key.startsWith(scope+'/'))drafts.delete(key);
    }
    return value;
   }finally{writing=undefined}
  }
  // Manual refresh and Activity reactivation construct the same read in different orders.
  const key=JSON.stringify([path,Object.keys(args).sort().map(k=>[k,args[k]])]),ticket=generation;
  let entry=reads.get(key);
  if(!entry||entry.until!==Infinity&&(fresh||entry.until<=Date.now())){
   const controller=new AbortController();
   entry={until:Infinity,task:send(controller.signal),controller,users:0};reads.set(key,entry);
   if(reads.size>18)reads.delete(reads.keys().next().value!);
   const current=entry;
   entry.task.then(()=>{current.until=Date.now()+30000},()=>{if(reads.get(key)===current)reads.delete(key)});
  }
  const current=entry;current.users++;
  const leave=()=>{if(--current.users===0&&current.until===Infinity)queueMicrotask(()=>{
   if(!current.users&&current.until===Infinity){current.controller.abort();if(reads.get(key)===current)reads.delete(key)}
  })};
  signal?.addEventListener('abort',leave,{once:true});
  const value=await current.task.finally(()=>{signal?.removeEventListener('abort',leave);if(!signal?.aborted)leave()});
  if(signal?.aborted)throw Error('Navigation cancelled.');
  if(generation!==ticket)throw Error('Workspace changed. Refresh to load current records.');
  return value;
 };
 return call;
}
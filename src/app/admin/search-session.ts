import type {Request} from '../../lib/admin/intelligence';

// Owned by the permission-keyed workspace, never a module singleton or persistent store.
export function searchSession(request:Request,drafts:Map<string,unknown>){
 const reads=new Map<string,{until:number;task:Promise<unknown>}>();
 let generation=0,writing:Promise<unknown>|undefined;
 const clear=()=>{generation++;reads.clear()};
 const call:Request=async(path,body,signal)=>{
  if(writing)await writing.catch(()=>undefined);
  const {fresh,...args}=body;
  const send=()=>request(path,args).catch(error=>{if(error.status===401||error.status===403){clear();drafts.clear()}throw error});
  if(body.op!=='list'){
   if(['history','export','inspect'].includes(String(body.op)))return send();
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
  const key=JSON.stringify(args),ticket=generation;
  let entry=reads.get(key);
  if(!entry||entry.until!==Infinity&&(fresh||entry.until<=Date.now())){
   entry={until:Infinity,task:send()};reads.set(key,entry);
   if(reads.size>10)reads.delete(reads.keys().next().value!);
   const current=entry;
   entry.task.then(()=>{current.until=Date.now()+30000},()=>{if(reads.get(key)===current)reads.delete(key)});
  }
  const value=await entry.task;
  if(signal?.aborted)throw Error('Navigation cancelled.');
  if(generation!==ticket)throw Error('Workspace changed. Refresh to load current records.');
  return value;
 };
 return call;
}
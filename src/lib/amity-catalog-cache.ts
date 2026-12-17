// Public catalog snapshots only. No visitor questions, identifiers or private data.
// Coalesce concurrent loads; never serve expired data or cache partial failures.
export function createPublicCatalogLoader<T>(load:()=>Promise<T>,complete:(value:T)=>boolean,ttlMs=5000,clock=Date.now){
 let current:{value:T;expires:number}|undefined;
 let pending:Promise<T>|undefined;
 const ttl=Math.max(0,Math.min(5000,ttlMs));
 return function get():Promise<T>{
  if(current&&clock()<current.expires)return Promise.resolve(current.value);
  current=undefined;
  if(pending)return pending;
  const task=Promise.resolve().then(load).then(value=>{if(complete(value)&&ttl>0)current={value,expires:clock()+ttl};return value;});
  pending=task;
  const clear=()=>{if(pending===task)pending=undefined;};
  void task.then(clear,clear);
  return task;
 };
}

import {AsyncLocalStorage} from 'node:async_hooks';

// Node-only boundary for the private function graph. No global fetch/cache patches.
if(typeof window!=='undefined'||!process.versions.node)throw Error('Server runtime required');
type Reads={until:number;values:Map<symbol,unknown>};
const reads=new AsyncLocalStorage<Reads>();
export function withPublicationReads<T>(until:number,work:()=>Promise<T>){
 if(Date.now()>=until)throw Error('Source deadline');
 return reads.run({until,values:new Map()},work);
}
function context(){
 const scope=reads.getStore();
 if(!scope||scope.until<=Date.now())throw Error('Outside publication read window');
 return scope;
}
export function sourceTimeout(){
 return AbortSignal.timeout(Math.max(1,Math.min(5000,context().until-Date.now())));
}
export function publicationCache<A extends unknown[],R>(fn:(...args:A)=>R){
 const id=Symbol();
 return (...args:A):R=>{
  const {values}=context();
  // Only memoize parameterless snapshot reads. Never reuse a pre-commit React cache.
  if(args.length)return fn(...args);
  if(!values.has(id))values.set(id,fn(...args));
  return values.get(id) as R;
 };
}
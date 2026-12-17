// Local-preview cost control. Cache approved generic guide drafts, never visitor messages
// or provider records. In production a shared atomic budget is still required.
export function createGuideBudget(now:()=>number=Date.now){
 const cache=new Map<string,{text:string;until:number}>();
 const inflight=new Map<string,Promise<string|null>>();
 const visitorAttempts=new Map<string,number>();
 let day='', attempts=0, minuteStart=0, minuteAttempts=0;
 const sync=()=>{const t=now(),key=new Date(t).toISOString().slice(0,10);if(key!==day){day=key;attempts=0;cache.clear();visitorAttempts.clear();}if(t-minuteStart>=60000||t<minuteStart){minuteStart=t;minuteAttempts=0;}return t;};
 return async (key:string,visitor:string,generate:()=>Promise<string|null>):Promise<{text:string|null;source:'cache'|'model'|'limit'|'unavailable'}>=>{
  const t=sync(),hit=cache.get(key);
  if(hit&&hit.until>t)return {text:hit.text,source:'cache'};
  const pending=inflight.get(key);if(pending){const text=await pending;return {text,source:text?'cache':'unavailable'};}
  // Reserve before awaiting. Limit distinct concurrent requests; failures also count.
  const used=visitorAttempts.get(visitor)??0;
  if(used>=12||attempts>=32||minuteAttempts>=6||inflight.size>=2)return {text:null,source:'limit'};
  attempts++;minuteAttempts++;visitorAttempts.set(visitor,used+1);
  const requestDay=day;
  const work=Promise.resolve().then(generate).catch(()=>null);inflight.set(key,work);
  try{const text=await work;if(text&&new Date(now()).toISOString().slice(0,10)===requestDay){const nextMidnight=Date.parse(requestDay+'T00:00:00Z')+86400000;cache.set(key,{text,until:nextMidnight});}return {text,source:text?'model':'unavailable'};}
  finally{inflight.delete(key);}
 };
}

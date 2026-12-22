type Feed={rates:Record<string,number>;updated:number;next:number};
const hour=3600000;
export function createRates(read=fetch,clock=Date.now){
 let last:Feed|undefined,retry=0,pending:Promise<void>|undefined;
 async function refresh(){
  retry=clock()+hour;
  try{
   const r=await read('https://open.er-api.com/v6/latest/INR',{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(5500)});
   if(!r.ok)return;
   const v=await r.json(),updated=v.time_last_update_unix*1000,next=v.time_next_update_unix*1000;
   if(v.result!=='success'||v.base_code!=='INR'||v.rates?.INR!==1||!Number.isSafeInteger(updated)||!Number.isSafeInteger(next)||updated>clock()+300000||updated<(last?.updated??0)||next<=updated||next-updated>48*hour)return;
   if(!Object.entries(v.rates).every(([k,n])=>/^[A-Z]{3}$/.test(k)&&typeof n==='number'&&Number.isFinite(n)&&n>0))return;
   last={rates:v.rates,updated,next};retry=Math.max(retry,next);
  }catch{/* Retain a dated, bounded fallback. */}
 }
 return async(from:string,to:string)=>{
  if(![from,to].every(x=>/^[A-Z]{3}$/.test(x)))return null;
  if(from===to)return {factor:1,updated:0,stale:false};
  if(clock()>=retry&&!pending)pending=refresh().finally(()=>{pending=undefined});
  await pending;
  if(!last||clock()-last.updated>72*hour)return null;
  const factor=last.rates[to]/last.rates[from];
  return Number.isFinite(factor)&&factor>0?{factor,updated:last.updated,stale:clock()>=last.next}:null;
 };
}

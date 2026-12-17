import type {FormEvent} from './amity-conversion';
export function trackAmityForm(requestId:string,sandbox:boolean,event:FormEvent){
 if(process.env.NODE_ENV!=='development')return;
 void fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'amity-form-metric',metric:{requestId,source:sandbox?'sandbox':'preview',event}}),signal:AbortSignal.timeout(10000)}).catch(()=>{});
}

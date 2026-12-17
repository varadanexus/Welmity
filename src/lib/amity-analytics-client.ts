import type {AnalyticsEvent} from './amity-analytics';
// Deliberately nonblocking. Only fixed event names and source are sent, never chat text.
export function trackAmity(event:AnalyticsEvent,sandbox:boolean){
 if(process.env.NODE_ENV!=='development')return;
 void fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'amity-analytics-event',event:{source:sandbox?'sandbox':'preview',event}}),signal:AbortSignal.timeout(10000)}).catch(()=>{});
}

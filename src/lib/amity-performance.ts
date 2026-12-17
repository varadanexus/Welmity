export type Channel='sandbox'|'preview'|'production'|'live_sandbox';
// Server-only collection eligibility. Production never shares local test channels.
export function performanceChannelAllowed(environment:string|undefined,managed:string|undefined,source:Channel,publicEnabled=false,performanceEnabled=false):boolean{
 return managed==='true'&&((source==='production'||source==='live_sandbox')?environment==='production'&&publicEnabled&&performanceEnabled:environment==='development'&&(source==='sandbox'||source==='preview'));
}
export type Provider='cloudflare'|'groq';
export type Metric=Provider|'router';
export type Outcome='accepted'|'rejected'|'http_error'|'network_error'|'model'|'cache'|'limit'|'unavailable';
export type Sample={metric:Metric;outcome:Outcome;ms:number};
export type PerformanceRow={day:string;source:Channel;metric:Metric;outcome:Outcome;count:number;total_ms:number;max_ms:number};
export function sample(metric:Metric,outcome:Outcome,ms:number):Sample{
 return {metric,outcome,ms:Math.max(0,Math.min(120000,Math.round(Number.isFinite(ms)?ms:0)))};
}
export function summarize(rows:PerformanceRow[],source:Channel,metric:Metric){
 const selected=rows.filter(r=>r.source===source&&r.metric===metric);
 const count=selected.reduce((n,r)=>n+r.count,0),total=selected.reduce((n,r)=>n+r.total_ms,0);
 const outcomes:Partial<Record<Outcome,number>>={};for(const r of selected)outcomes[r.outcome]=(outcomes[r.outcome]??0)+r.count;
 return {count,mean:count?Math.round(total/count):null,max:count?Math.max(...selected.map(r=>r.max_ms)):null,outcomes,acceptedRate:metric!=='router'&&count?100*(outcomes.accepted??0)/count:null};
}

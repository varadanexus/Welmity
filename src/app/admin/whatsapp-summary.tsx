'use client';
import {useState} from 'react';
import {request,useData} from './whatsapp-campaign-controls';
import {templateTitle} from '../../lib/admin/whatsapp-campaign';
import {inrUnits} from '../../lib/admin/whatsapp-inr';
import './whatsapp-summary.css';

const periods=['Today','Yesterday','Last 7 days','Last 30 days','Current month','Previous month','Custom'];
const sections=['Messaging','Templates','Campaigns','Expenditure','Consent'];
const statuses=['received','queued','accepted','sending','sent','delivered','read','failed','undelivered','uncertain','reserved'];
const iso=(ms:number)=>new Date(ms).toISOString().slice(0,10);
function dates(period:string){
 const today=iso(Date.now()+19800000),month=today.slice(0,8)+'01',prior=iso(Date.parse(month)-86400000),ago=(days:number)=>iso(Date.parse(today)-days*86400000);
 if(period==='Previous month')return {start:prior.slice(0,8)+'01',end:prior};
 if(period==='Yesterday')return {start:ago(1),end:ago(1)};
 return {start:period==='Current month'?month:ago(period==='Last 7 days'?6:period==='Last 30 days'?29:0),end:today};
}
const initial=()=>({...dates('Current month'),kind:'',category:'',template:'',campaign:'',status:''});
type Row={section:string;kind:string;status:string;template:string;campaign:string;campaign_id:string;day:string;category:string;language:string;total:number;confirmed:number;failures:number;bulk:number;pending:number;estimate:string|null;outstanding:string|null;latest:string};
type Result={rows:Row[];generated:string;enforced:boolean;contacts:Record<string,number>;budget:{used:string|null;cap:number|null;month:string}};
const money=(n:number|string|null)=>n===null?'Unavailable':inrUnits(Number(n));
const clock=(v:string)=>new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST';
export default function Summary(){
 const [filters,set]=useState(initial),[period,choose]=useState('Current month'),[section,select]=useState('Messaging'),[error,warn]=useState(''),[busy,lock]=useState(false);
 const body={...filters,op:'summary',group:false,download:''};
 const {data,state,reload}=useData<Result>(body,false,{delay:300,retainKey:JSON.stringify(filters)});
 const rows=data?.rows.filter(r=>r.section===section)??[],messages=data?.rows.filter(r=>r.section==='Messaging')??[];
 const outgoing=messages.filter(r=>r.kind!=='Inbound');
 const sum=(list:Row[],key:'total'|'estimate'|'pending'|'confirmed'|'outstanding'='total')=>list.reduce((a,r)=>a+Number(r[key]),0);
 const cost=(list:Row[])=>money(list.some(r=>r.estimate===null)?null:sum(list,'estimate'));
 const budget=data?.budget, peak=Math.max(1,...rows.map(r=>r.total));
 async function download(format:string){
  if(!data||busy)return;
  lock(true);warn('');try{
   const response=await request<Result&{csv:string}>({...body,download:format});
   if(format==='Print'){
    const frame=document.createElement('iframe');frame.hidden=true;document.body.appendChild(frame);
    const doc=frame.contentDocument!;
    const style=doc.createElement('style');style.textContent='body{font:14px system-ui;color:#154457}h1{color:#076966}p{border-bottom:1px solid #ddd;padding:6px;break-inside:avoid;overflow-wrap:anywhere}';doc.head.append(style);
    const line=(s:string,tag='p')=>{const el=doc.createElement(tag);el.textContent=s;doc.body.append(el)};
    line('WELMITY · WhatsApp · '+section,'h1');line(clock(response.generated));
    if(section==='Consent'){line('Current active contacts, suppression destinations and lifetime opt-out events');for(const [k,n] of Object.entries(response.contacts))line(`${k.replaceAll('_',' ')}: ${n}`)}
    else{line('IST · '+Object.entries(filters).filter(([,v])=>v).map(([k,v])=>`${k}: ${v}`).join(' · '));
     for(const r of response.rows.filter(r=>r.section===section))line(`${r.template||r.campaign||(r.day?`${r.day} · ${r.kind}`:null)||r.kind} ${r.status||''} · ${r.total} records · ${r.confirmed} delivered including read · ${r.failures} failures · ${money(r.estimate)} estimated, not provider billing`)}
    frame.contentWindow!.print();setTimeout(()=>frame.remove(),60000);return;
   }
   const a=document.createElement('a');a.download=`WELMITY-${section}.csv`;a.href=URL.createObjectURL(new Blob(['\ufeff',response.csv],{type:'text/csv;charset=utf-8'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  }catch(e){warn((e as Error).message)}finally{lock(false)}
 }
 return <section className="wk-panel wa-summary"><h2>Messaging reports</h2><p>Production ledger · Asia/Kolkata · inclusive dates</p>
 <fieldset disabled={busy}><div className="was-fields"><label>Period<select value={period} onChange={e=>{choose(e.target.value);if(e.target.value!=='Custom')set({...filters,...dates(e.target.value)})}}>{periods.map(p=><option key={p}>{p}</option>)}</select></label>
 {(['start','end','kind','template','campaign','category','status'] as const).map(k=>{
  const choices=k==='kind'?['Free-form','Inbound','Operational','Dynamic','Campaign','Authentication OTP']:k==='category'?['utility','marketing','authentication']:k==='status'?statuses:null;
  const date=k==='start'||k==='end',change=(v:string)=>{if(date)choose('Custom');set({...filters,[k]:v})};
  return <label key={k}>{k==='kind'?'Message type':k[0].toUpperCase()+k.slice(1)}{choices?<select value={filters[k]} onChange={e=>change(e.target.value)}><option value="">All</option>{choices.map(v=><option key={v}>{v}</option>)}</select>:<input type={date?'date':'search'} maxLength={100} value={filters[k]} onChange={e=>change(e.target.value)}/>}</label>;
 })}</div><button onClick={()=>{set(initial());choose('Current month');reload()}}>Reset filters</button>
 <nav aria-label="Report sections">{sections.map(s=><button key={s} aria-pressed={s===section} onClick={()=>select(s)}>{s}</button>)}</nav></fieldset>
 {state}{error&&<p role="alert">{error}</p>}{data&&budget&&<>
 {section==='Consent'?<><p>Current active contacts, independent of traffic filters. Suppression covers all destinations; opt-outs are lifetime events.</p><div className="was-fields">{Object.entries(data.contacts).map(([k,n])=><article key={k}>{k.replaceAll('_',' ')}<strong>{n}</strong></article>)}</div></>:<>
 <div className="was-fields">{Object.entries({'Outbound reservations':sum(outgoing),Inbound:sum(messages)-sum(outgoing),'Delivered incl. read':sum(outgoing,'confirmed'),'Pending reconciliation':sum(outgoing,'pending'),'Estimated total':cost(outgoing),'Operational incl. campaigns':cost(outgoing.filter(r=>r.kind!=='Authentication OTP')),'Authentication OTP':cost(outgoing.filter(r=>r.kind==='Authentication OTP')),'Campaign estimate':cost(outgoing.filter(r=>r.kind==='Campaign')),'Outstanding estimate':money(outgoing.some(r=>r.pending&&r.outstanding===null)?null:sum(outgoing,'outstanding'))}).map(([k,v])=><article key={k}>{k}<strong>{v}</strong></article>)}</div>
 <p>Current month, all traffic · Budget {data.enforced?'enforced':'not enforced'} · Recorded estimate {money(budget.used)} / {money(budget.cap)} · Balance {money(budget.cap===null||budget.used===null?null:budget.cap-Number(budget.used))}</p>
  <p>Operational and authentication estimates add up to the filtered outbound total. Campaigns are a subset of operational traffic. OTP reservations count once at the monthly template rate and have no delivery receipts. The shared budget uses monthly rates for all reservations, independent of these filters. Latest receipt only. Reserved and uncertain are pending. Acceptance is not delivery; missing reads do not imply unread. Estimates use saved template prices where available, otherwise the dispatch month’s rates. Monthly rates lock after the first reservation. Estimates are not provider billing.</p>
 {!rows.length&&<p>No matching records. Try resetting the filters.</p>}
 {rows.map((r,i)=><article key={i}><b>{r.template?templateTitle(r.template):r.campaign||(r.day?`${r.day} · ${r.kind}`:null)||`${r.kind} · ${r.status}`}</b> · {r.total} records
 <meter aria-label="Relative volume" min={0} max={peak} value={r.total}/>
 {r.template&&<small>{r.template} · {r.category||'Category unavailable'} · {r.language||'Language unavailable'} · {r.total-r.bulk} individual / {r.bulk} campaign · Last used {clock(r.latest)}</small>}
 {r.campaign&&<small>Campaign {r.campaign_id.slice(0,8)}</small>}
 {r.kind!=='Inbound'&&<small>{r.confirmed} delivered incl. read · {r.failures} failed or undelivered ({(100*r.failures/r.total).toFixed(1)}% of records) · {money(r.estimate)} estimated</small>}
 {section!=='Messaging'&&<small>{statuses.slice(1).map(k=>[k,Number(r[k as keyof Row])]).filter(([,n])=>n).map(([k,n])=>`${k}: ${n}`).join(' · ')}</small>}</article>)}
 </>}
 <small>Generated {clock(data.generated)} · Exports are logged</small>
 <button disabled={busy||section!=='Consent'&&!rows.length} onClick={()=>download(section)}>Export CSV</button><button disabled={busy} onClick={()=>download('Print')}>Print / Save PDF</button></>}
 </section>;
}
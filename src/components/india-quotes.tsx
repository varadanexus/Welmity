'use client';
import {useState,useEffect} from 'react';
import {Currency,codes,Converter} from './converter';
import {sources} from '../lib/india';
const liveRates=process.env.NODE_ENV==='development';
const procedures=[
 ['Knee replacement','Primary total replacement of one knee: match the implant, room and physiotherapy.'],
 ['Coronary artery bypass surgery','Match graft count, surgical approach and included intensive care nights.'],
 ['Hip replacement','Compare primary single hip replacement, implant material and assisted recovery.'],
 ['Cancer surgery · breast lumpectomy','Check pathology and lymph node assessment separately. Do not compare a single operation with a full oncology plan.'],
 ['Spine surgery','Match levels and whether decompression includes fusion and hardware.'],
 ['IVF treatment','Compare a single cycle, medication, retrieval, transfer and storage separately. Check eligibility first.'],
 ['Cataract surgery','Compare one eye, the same lens model and follow-up visits.'],
 ['Dental implants','Check whether one implant includes the abutment, crown and any graft.'],
 ['Bariatric surgery','Match sleeve gastrectomy with the same operation and nutrition follow-up, not gastric bypass.']];
const regions=[['United States','USD'],['United Kingdom','GBP'],['United Arab Emirates','AED'],['Singapore','SGD'],['Thailand','THB'],['Türkiye','TRY'],['India','INR']];
function useRate(from:string,to:string,active:boolean){
 const [rate,save]=useState<{pair:string;factor:number;updated:number;stale:boolean}>();
 const pair=from+':'+to;
 useEffect(()=>{
  if(!liveRates||!active||from===to||!codes.includes(to))return;
  const ac=new AbortController();
  const load=()=>fetch('/api/indicative-rate?from='+from+'&to='+to,{signal:ac.signal,referrerPolicy:'no-referrer',credentials:'omit'}).then(r=>r.ok?r.json():null).then(v=>{if(!ac.signal.aborted)save(v&&{...v,pair})}).catch(()=>{if(!ac.signal.aborted)save(undefined)});
  void load();const timer=setInterval(load,3600000);return()=>{clearInterval(timer);ac.abort()};
 },[pair,from,to,active]);
 return from===to?{factor:1,updated:0,stale:false}:rate?.pair===pair?rate:undefined;
}
export function Quotes(){
 const [procedure,pick]=useState(0),[region,change]=useState(0),[target,set]=useState('USD'),[first,left]=useState(''),[second,right]=useState('');
 const [other,unit]=regions[region], ready=+first>0&&+second>0&&codes.includes(target);
 const a=useRate(liveRates?'INR':target,target,ready),b=useRate(liveRates?unit:target,target,ready);
 const x=+first*(a?.factor||0),y=+second*(b?.factor||0);
 const money=(v:number)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:target,currencyDisplay:'code'}).format(v);
 return <div className="planner-surface quotes">
 <div className="inputs"><label>Procedure<select value={procedure} onChange={e=>{pick(+e.target.value);left('');right('')}}>{procedures.map(([t],i)=><option key={t} value={i}>{t}</option>)}</select></label>
 <label>Compare India with<select value={region} onChange={e=>{change(+e.target.value);right('')}}>{regions.map(([name],i)=><option key={name} value={i}>{name}</option>)}</select></label></div>
 <p>{procedures[procedure][1]}</p>
 {!liveRates&&<p>Enter both quotes in the same currency. This comparison does not convert amounts. Changing the currency clears both quotes.</p>}
 <div className="inputs"><label>India quote · {liveRates?'INR':target}<input type="number" min="0" step="any" value={first} onChange={e=>left(e.target.value)}/></label><label>{other} quote · {liveRates?unit:target}<input type="number" min="0" step="any" value={second} onChange={e=>right(e.target.value)}/></label><Currency label={liveRates?'Display currency':'Quote currency'} value={target} set={v=>{if(!liveRates){left('');right('')}set(v)}}/></div>
 <div aria-live="polite">{ready&&x>0&&y>0&&Number.isFinite(x+y)?<>{[x,y].map((v,i)=><p key={i}>{i?other:'India'} · {money(v)}<meter aria-label={i?other:'India'} value={v} max={Math.max(x,y)}/></p>)}<strong>Second quote minus first: {money(y-x)}</strong><p>{[a,b].map((v,i)=>v?.updated?<small key={i}>{i?unit:'INR'} · {v.stale?'Last available':'Indicative'} rate {new Date(v.updated).toLocaleDateString('en-GB',{timeZone:'UTC'})}. </small>:null)}</p></>:<p>{ready?'Waiting for rates. If unavailable, use the original amounts.':'Enter two positive quoted totals and a supported currency. Amounts stay in this page.'}</p>}</div>
 <small>Bank fees and travel costs may differ. {liveRates&&<a href="https://www.exchangerate-api.com" rel="noreferrer">Rates by ExchangeRate-API</a>}</small>
 {liveRates&&procedure===0&&<details className="fold"><summary>Historical context · Singapore knee bills</summary><p>{sources.bill[3]} In 2023 the range was SGD 36,895–48,590. This is not an India comparison. Convert either endpoint at an indicative current rate:</p><Converter source="SGD"/><a href={sources.bill[1]}>{sources.bill[0]} ↗</a></details>}
 </div>
}

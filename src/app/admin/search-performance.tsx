'use client';
import dynamic from 'next/dynamic';
import {useEffect,useMemo,useRef,useState} from 'react';
import {addDays,day,daysBetween,type Body,type Request,type Report} from '../../lib/admin/intelligence';
import {reportCache,useReport,type Period} from './search-report-cache';
import Trend from './search-trend';
import Controls,{timestamp} from './search-controls';
import './search-performance.css';

const Breakdown=dynamic(()=>import('./search-breakdown'),{loading:()=> <div role="status" className="sp-loader">Opening report…</div>});
const tabs:Record<string,string>={query:'Queries',page:'Pages',country:'Countries',device:'Devices',brand:'Brand',language:'Language',details:'Provider reports'};
function preset(days:number){const to=day(-3);return {from:addDays(to,1-days),to}}
function Skeleton(){return <div className="sp-loader" role="status">Loading cached performance…<div className="sp-kpis"><i/><i/><i/><i/></div><i/></div>}

export default function Performance({request}:{request:Request}){
 const store=useMemo(()=>reportCache(request),[request]);
 const [period,select]=useState<Period>(()=>({provider:'Google',channel:'API',...preset(28)}));
 const {provider,channel,from,to}=period,google=provider==='Google',api=channel==='API';
 const [epoch,bump]=useState(0),[kind,choose]=useState(''),[notice,tell]=useState(''),[error,warn]=useState('');
 const [saving,save]=useState(''),locked=useRef(false);
 const source={store,period,epoch};
 const {data:b,loading,error:loadError}=useReport<Report>(source,'date');
 useEffect(()=>()=>store.pause(),[store]);
 function refresh(){store.clear(true);bump(n=>n+1)}
 function change(p:Partial<Period>){
  const next={...period,...p};
  if(locked.current)return;
  if(next.from>next.to||daysBetween(next.from,next.to)>90){warn('Choose 1–90 days, starting on or before the end date.');return}
  warn('');tell('');
  if(provider!==next.provider||channel!==next.channel)choose('');
  select(next);
 }
 async function run(op:string,args:Body={}){
  if(locked.current||loading||loadError||!b)return;
  locked.current=true;save(op);warn('');tell('');
  try{
   const result=await store.send(period,op,args) as {notice:string;preview?:{rows:number;days:number;first:string;last:string}};
   const preview=result.preview;
   tell(preview?`${result.notice} ${preview.rows} rows across ${preview.days} dates (${preview.first} – ${preview.last}).`:result.notice);
   if(op==='sync'){
    // The server has committed the enqueue. Don't reload analytics or enqueue again.
    store.queued(period,b);
   }else if(!preview){store.clear();bump(n=>n+1)}
  }catch(e){warn(e instanceof Error?e.message:'Request failed. Refresh status before retrying.')}
  finally{save('');locked.current=false}
 }
 const latest=b?.points.filter(p=>p.day>=from).map(p=>p.day).sort().pop();
 const dashboard=google?'https://search.google.com/search-console?resource_id=sc-domain%3Awelmity.com':'https://www.bing.com/webmasters/';
 return <section className="ws-search sp" aria-busy={loading||!!saving}>
  <header><div><small>SEARCH & SEO　/　PRIVATE ANALYTICS</small><h1>Search performance</h1>
   <span>{api?'Provider observations':'Imported observations'} · {google?'Google Search Console':'Bing Webmaster Tools'}</span></div>
   <button disabled={!!saving||loading} onClick={()=>{tell('');warn('');refresh()}} title="Read stored data without calling the provider">{loading?'Refreshing…':'↻ Refresh cache'}</button>
  </header>
  <fieldset className="sp-toolbar" disabled={!!saving}>
   <div className="sp-line"><div className="sp-row"><div className="sp-group" role="group" aria-label="Search provider">
    {['Google','Bing'].map(p=><button key={p} aria-pressed={provider===p} onClick={()=>change({provider:p})}><i data-on={b?.connections[p]==='Enabled'}/>{p} <small>{b?.connections[p]??'…'}</small></button>)}
   </div><select aria-label="Source" value={channel} onChange={e=>change({channel:e.target.value})}><option value="API">API cache</option><option value="CSV">CSV imports</option></select></div>
   <a href={dashboard} target="_blank" rel="noreferrer">Open {provider} dashboard ↗</a></div>
   <form className="sp-row" key={from+to} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);change({from:String(f.get('from')),to:String(f.get('to'))})}}>
    <div className="sp-group" role="group" aria-label="Date presets">{[7,28,90].map(n=><button type="button" key={n} title="Ends three days ago to allow for reporting delays" aria-pressed={to===day(-3)&&daysBetween(from,to)===n} onClick={()=>change(preset(n))}>{n} days</button>)}</div>
    <label>From<input type="date" name="from" required max={day()} defaultValue={from}/></label><label>Through<input type="date" name="to" required max={day()} defaultValue={to}/></label><button>Apply dates</button>
   </form>
  </fieldset>
  {(error||loadError)&&<p role="alert">{error||loadError}</p>}
  <div role="status" aria-live="polite">{saving?(saving==='sync'?'Submitting report…':'Working…'):notice}</div>
  {!b&&loading&&<Skeleton/>}
  {b&&<>
   <fieldset disabled={!!saving||loading||!!loadError}><Controls key={provider+channel} source={source} board={b} run={run} busy={!!saving}/></fieldset>
   <div className="sp-line"><small>{google?'Pacific calendar dates':'Provider calendar dates'} · Latest daily observation: {latest??'—'} · Cache write: {timestamp(b.updated)}</small><small>First-party organic tags · {b.organic??'Unavailable'}</small></div>
   {b.updated&&Date.parse(b.updated)<Date.now()-604800000&&<p role="status">Daily cache last updated more than seven days ago.</p>}
   {latest&&latest<to&&<small>Coverage ends before the selected end date.</small>}
   {b.limited&&<p role="alert">Partial cache. Shorten the date range before comparing.</p>}
   {!google&&api&&<small>Bing totals cover all verticals. No total position, country or device data. Pages and queries update weekly.</small>}
   <Trend key={provider+channel+from+to} points={b.points} from={from} to={to}/>
   <article><h2>Report explorer</h2><div className="sp-tabs" role="group" aria-label="Breakdown">
    {Object.entries(tabs).filter(([id])=>id==='details'?api:google||!api||!['country','device'].includes(id)).map(([id,label])=><button key={id} aria-pressed={kind===id} onClick={()=>choose(kind===id?'':id)}>{label}</button>)}
   </div>{kind?<Breakdown key={kind+provider+channel+from+to} source={source} kind={kind} title={tabs[kind]}/>:<p>Select a breakdown to explore cached results. This won’t queue a sync.</p>}
   <small>Brand matches “welmity” in queries. Language uses the registered page path. Organic tags count unexpired website enquiries by provider and organic medium, not conversions.</small></article>
  </>}
 </section>;
}
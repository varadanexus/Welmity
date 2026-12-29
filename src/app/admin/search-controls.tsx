'use client';
import {useEffect,useState} from 'react';
import {addDays,dataHeader,daysBetween,metrics,type Report} from '../../lib/admin/intelligence';
import {useReport,type Source} from './search-report-cache';
import type {Task} from './search-research';

type Props={source:Source;board:Report;run:Task;busy:boolean};
export function timestamp(value:string|null){return value?new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'—'}
function Sync({source,board:b,run,busy}:Props){
 const {provider,from,to}=source.period,google=provider==='Google',length=daysBetween(from,to);
 const [kind,choose]=useState('date');
 const reports=google?[...metrics,'sitemap','inspection']:['date','page','query','sitemap','crawl','inbound'];
 const needsPath=kind==='inbound'||kind==='inspection';
 const {data,loading,error}=useReport<{paths:string[]}>(source,needsPath?'paths':'');
 if(length>31)return <p>Select up to 31 days to queue a report. Wider ranges are cache only.</p>;
 return <form className="sp-row" onSubmit={e=>{
  e.preventDefault();const f=new FormData(e.currentTarget);
  void run('sync',{kind,incremental:f.has('incremental'),path:f.get('path'),part:Number(f.get('part')??1)-1,...(f.has('previous')?{from:addDays(from,-length),to:addDays(from,-1)}:{})});
 }}>
  <label>Report<select value={kind} onChange={e=>choose(e.target.value)}>{reports.map(k=><option key={k}>{k}</option>)}</select></label>
  {needsPath&&<label>Registered path<select required name="path"><option value="">{loading?'Loading…':'Select a path'}</option>{data?.paths.map(p=><option key={p}>{p}</option>)}</select>{error}</label>}
  {kind==='inbound'&&<label>Link page<input required name="part" type="number" min={1} max={20} defaultValue={1}/></label>}
  {metrics.includes(kind)&&<><label className="sp-switch"><input role="switch" type="checkbox" name="previous"/>Prior period</label>
   <label className="sp-switch" title="Turn off to backfill the entire selection"><input role="switch" type="checkbox" name="incremental" defaultChecked/>Resume from last date</label></>}
  <button disabled={busy||loading||b.calls>=24||b.queue!=='Idle'||Date.parse(b.next_at)>Date.now()}>Queue report</button>
 </form>;
}
function Import({run,google}:{run:Task;google:boolean}){
 const [csv,set]=useState('');
 return <details><summary>Import CSV</summary><p>{google?'Search Console · Performance export':'Bing Webmaster · Page, Query or Rank & Traffic export'}. Use a dated export with clicks, impressions and position, or this normalized format:</p>
  <pre>{dataHeader.join(',')}</pre><input type="file" aria-label="Upload CSV" accept=".csv" onChange={async e=>{const f=e.target.files?.[0];if(f)set(f.size>75000?'File too large':await f.text())}}/>
  <textarea aria-label="CSV preview" rows={4} value={csv} onChange={e=>set(e.target.value)}/>
  <div className="sp-row"><button disabled={!csv||csv.length>19000} onClick={()=>run('preview',{csv,preview:true})}>Preview and validate</button><button disabled={!csv||csv.length>19000} onClick={()=>run('import',{csv})}>Import snapshots</button></div>
 </details>;
}
export default function Controls(props:Props){
 const {source,board:b,run,busy}=props,{provider,channel,from,to}=source.period;
 const google=provider==='Google',api=channel==='API',waiting=b.queue!=='Idle';
 const status=waiting?(b.queue==='Running'?'Processing':b.queue):b.problem?'Failed':b.last_ok?'Completed':'Idle';
 const next=Date.parse(b.next_at),now=Date.now();
 const [,redraw]=useState(0);
 useEffect(()=>{
  const delay=next-Date.now();
  if(delay>0&&delay<2147483000){
   const timer=setTimeout(()=>redraw(n=>n+1),delay+100);
   return ()=>clearTimeout(timer);
  }
 },[next]);
 const eligible=b.calls>=24?'Budget resets at 00:00 UTC':next>now?timestamp(b.next_at):waiting?'After current job':!b.enabled||!b.configured?'Not ready':'Now · duplicate limits apply';
 return <>
  <article className="sp-sync"><div className="sp-line"><strong role="status" className="sp-badge" data-error={status==='Failed'}>{status}</strong>
   <span>Last API success <b>{timestamp(b.last_ok)}</b></span><span>Next eligible <b>{eligible}</b></span>
   <small>Worker · every 5 min{waiting&&b.queue!=='Running'?' · next tick ≈ '+timestamp(new Date((Math.floor(now/300000)+1)*300000).toISOString()):''}</small></div>
   {b.outcome&&<small>Last result · {b.outcome}</small>}{b.problem&&<p role="alert">{b.problem}</p>}
   {api&&b.configured&&b.enabled&&b.rights.includes('sync')&&<Sync {...props}/>}
   {api&&waiting&&<small>Stay signed in. Refresh the cache after pickup to see the result.</small>}
  </article>
  {!api&&b.rights.includes('import')&&(daysBetween(from,to)<=31?<Import run={run} google={google}/>:<p>Choose up to 31 days to import CSV.</p>)}
  <details><summary>Connection & retention · {b.enabled?'Enabled':'Disabled'} · Daily totals {b.daily?'on':'off'}</summary>
   <dl>{Object.entries({'OAuth grant':b.grantReady?'Registered':'Owner authorization required','Worker check-in':timestamp(b.workerSeen),'Production queue':b.configured?'Ready':'Unavailable · check release, grant and heartbeat','Job':b.queue,'Daily budget':`${b.calls} / 24 UTC`,'Retention':b.retention+' days','Coverage':b.coverage?.days?`${b.coverage.first_day} – ${b.coverage.last_day} · ${b.coverage.days} dates`:'None','Daily totals':b.daily?'Requested from 10:20 UTC':'Off'}).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
   {b.rights.includes('connections')&&<form key={b.revision} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run('connections',{enabled:f.has('enabled'),...(b.owner?{daily:f.has('enabled')&&f.has('daily')}:{}),retention:f.get('days'),revision:b.revision})}}>
    <div className="sp-row"><label className="sp-switch"><input type="checkbox" role="switch" name="enabled" defaultChecked={b.enabled} disabled={!b.enabled&&(!b.configured||!b.owner)}/>Enable API reads (Owner activation)</label>
     {b.owner&&<label className="sp-switch"><input type="checkbox" role="switch" name="daily" defaultChecked={b.enabled&&b.daily}/>Automatically retrieve daily totals</label>}
     <label>Retention · days<input type="number" name="days" min={7} max={180} required defaultValue={b.retention}/></label><button disabled={busy}>Save settings</button></div>
    <small>Saving cancels outstanding requests. Reducing retention removes older samples. Disabling stops daily reporting.</small>
   </form>}
  </details>
 </>;
}
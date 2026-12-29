'use client';
import {useState} from 'react';
import {localeOf} from '../../lib/locales';
import {addDays,dataHeader,day,daysBetween,metrics,type Point,type Report,type Body} from '../../lib/admin/intelligence';
import type {Task} from './search-research';

function summarize(points:Point[]){
 let clicks=0,impressions=0,weight=0,rank=0;
 for(const p of points){clicks+=p.clicks;impressions+=p.impressions;if(p.position!==null){weight+=p.impressions;rank+=p.position*p.impressions}}
 return {clicks,impressions,ctr:impressions?(100*clicks/impressions).toFixed(2)+'%':'Unavailable',position:weight&&weight===impressions?(rank/weight).toFixed(2):'Unavailable',dates:new Set(points.map(p=>p.day)).size};
}
function group(rows:Point[],kind:string){
 const map=new Map<string,Point[]>();
 for(const p of rows){
  if(p.kind!==(kind==='brand'?'query':kind==='language'?'page':kind))continue;
  const label=kind==='brand'?(/welmity/i.test(p.label)?'Branded':'Non-branded'):kind==='language'?localeOf(p.label.split('/')[1]):p.label;
  const group=map.get(label)??[];group.push(p);map.set(label,group);
 }
 return new Map([...map].map(([key,values])=>[key,summarize(values)] as const));
}
export default function Performance({board:b,run,params}:{board:Report;run:Task;params:Body}){
 const [kind,choose]=useState('date'),[csv,set]=useState(''),[view,show]=useState('All');
 const from=String(params.from),to=String(params.to),google=params.provider==='Google',api=params.channel==='API';
 const duration=daysBetween(from,to);
 const before=addDays(from,-daysBetween(from,to)),until=addDays(from,-1);
 const current=b.points.filter(p=>p.day>=from),prior=b.points.filter(p=>p.day<from);
 const now=summarize(current.filter(p=>p.kind==='date')),then=summarize(prior.filter(p=>p.kind==='date'));
  const dashboard=google?'https://search.google.com/search-console?resource_id=sc-domain%3Awelmity.com':'https://www.bing.com/webmasters/';
 const reports=google?[...metrics,'sitemap','inspection']:['date','page','query','sitemap','crawl','inbound'];
 const latest=current.map(p=>p.day).sort().pop();
 return <><form className="ws-tools" onSubmit={e=>{e.preventDefault();void run('list',Object.fromEntries(new FormData(e.currentTarget)))}}>
  <label>Provider<select name="provider" defaultValue={String(params.provider)}><option>Google</option><option>Bing</option></select></label>
  <label>Source<select name="channel" defaultValue={String(params.channel)}><option>API</option><option>CSV</option></select></label>
  <label>From<input required type="date" name="from" defaultValue={from} max={day()}/></label><label>Through<input required type="date" name="to" defaultValue={to} max={day()}/></label><button>View cached period</button></form>
  <article><h2>{String(params.provider)} · {api?'Provider observations':'Imported observations'} · {from} – {to}</h2>
    <p>Prior period: {before} – {until} ({google?'America/Los_Angeles calendar dates':'provider-exported calendar dates'}). Site totals cover {now.dates}/{duration} and {then.dates}/{duration} dates. Missing dates are not zero. Top rows may be incomplete. Latest observation: {latest??'Unavailable'}.</p>
   <a href={dashboard} target="_blank" rel="noreferrer">Open provider dashboard ↗</a>
    {b.limited&&<p role="alert">Partial cache view. Shorten the range before comparing.</p>}
    {latest&&latest<to&&<p role="status">Coverage ends before the selected end date. Missing observations are unavailable.</p>}
    {b.updated&&Date.parse(b.updated)<Date.now()-7*86400000&&<p role="status">Stale cache · no updates to this view for seven days.</p>}
   {!google&&api&&<p>Bing: all-vertical totals; total position, country and device are unavailable here. Page and query reports update weekly.</p>}
    <dl>{Object.entries({'Daily totals':b.daily?'Requested · from 10:20 UTC':'Off','OAuth grant':b.grantReady?'Registered · access checked on sync':'Owner authorization required','Worker check-in':b.workerSeen,'Production queue':b.configured?'Ready':'Unavailable · check release switch, grant and Worker schedule','EMS connection':b.enabled?'Enabled':'Disabled','Current job':b.queue,'Last result':b.outcome,'Last API success':b.last_ok,'Latest selected observation':latest,'Coverage retained':b.coverage?.first_day&&b.coverage.last_day?`${b.coverage.first_day} – ${b.coverage.last_day} · ${b.coverage.days} dates`:'None','Newest cache write':b.updated,'Daily sync budget':`${b.calls} / 24 UTC`,'Next eligible after':b.next_at,'Retention':b.retention+' days'}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v??'None'}</dd></div>)}</dl>
   {b.problem&&<p role="alert">{b.problem}</p>}
   {b.rights.includes('connections')&&<details><summary>Manage connection and retention</summary>
    <form key={`${params.provider}:${b.revision}`} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run('connections',{enabled:f.has('enabled'),...(b.owner?{daily:f.has('enabled')&&f.has('daily')}:{}),retention:f.get('days'),revision:b.revision})}}>
     <label><input type="checkbox" name="enabled" defaultChecked={b.enabled} disabled={!b.enabled&&(!b.configured||!b.owner)}/> Enable API reads (Owner activation)</label>
     {b.owner&&<label><input type="checkbox" name="daily" defaultChecked={b.enabled&&b.daily}/> Automatically retrieve daily totals</label>}
     <label>Days · reducing removes older samples<input name="days" type="number" min={7} max={180} required defaultValue={b.retention}/></label><p>Saving cancels outstanding requests. Disabling also stops daily reporting.</p><button>Save settings</button>
    </form></details>}
   {api&&b.configured&&b.enabled&&b.rights.includes('sync')&&<form className="ws-tools" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run('sync',{kind,incremental:f.has('incremental'),path:f.get('path'),part:Number(f.get('part')??1)-1,...(f.has('previous')?{from:before,to:until}:{})})}}>
    <label>Report<select value={kind} onChange={e=>choose(e.target.value)}>{reports.map(k=><option key={k}>{k}</option>)}</select></label>
    {['inspection','inbound'].includes(kind)&&<label>Public path<select required name="path">{b.paths.map(p=><option key={p}>{p}</option>)}</select></label>}
    {kind==='inbound'&&<label>Link page<input type="number" name="part" required min={1} max={20} defaultValue={1}/></label>}
    {metrics.includes(kind)&&<label><input type="checkbox" name="previous"/> Sync prior period instead</label>}
    {metrics.includes(kind)&&<label><input type="checkbox" name="incremental" defaultChecked/> Resume from last cached date (uncheck for backfill)</label>}
    <button disabled={!b.configured||!b.enabled||b.calls>=24||b.queue!=='Idle'}>Queue selected report</button><small>Worker pickup every five minutes. Stay signed in and refresh the cache view to see results.</small></form>}
   {!api&&b.rights.includes('import')&&<details><summary>Import {google?'Google Search Console':'Bing Webmaster'} CSV</summary><p>{google?'Export a Performance report from the native Google Search Console dashboard, or use the normalized template below. Native exports must include Date, Clicks, Impressions and Position; dimension exports should be converted to the template so every row retains its Pacific calendar date.':'Export the Bing Webmaster Reports → Page Traffic, Query Traffic or Rank & Traffic report. Native imports must include Date, Clicks, Impressions and Avg. position. Bing dates are provider-exported calendar dates and are not converted to America/Los_Angeles; retain the dates exactly as exported. Use the normalized template when combining page or query dimensions.'} Imported data is bounded and may be incomplete; missing dates are not zero.</p><a href={`data:text/csv;charset=utf-8,${encodeURIComponent(dataHeader.join(',')+'\n')}`} download={`welmity-${google?'google-search-console':'bing-webmaster'}-template.csv`}>Download normalized CSV template</a><pre>{dataHeader.join(',')}</pre><input type="file" aria-label="Performance CSV" accept=".csv" onChange={async e=>{const f=e.target.files?.[0];if(f)set(f.size>75000?'File too large':await f.text())}}/><textarea aria-label="Performance CSV preview" value={csv} onChange={e=>set(e.target.value)}/><button disabled={!csv||csv.length>19000} onClick={()=>run('preview',{csv,preview:true})}>Preview and validate</button><button disabled={!csv||csv.length>19000} onClick={()=>run('import',{csv})}>Import validated snapshots</button></details>}
  </article>
  <div className="ws-stats">{(['clicks','impressions','ctr','position'] as const).map(k=><div key={k}>{k==='position'?'Average position':k.toUpperCase()}<strong>{now.dates?now[k]:'Unavailable'}</strong><small>Prior: {then.dates?then[k]:'Unavailable'}</small></div>)}</div>
  <p>Derived: CTR = clicks ÷ impressions; position weighted by impressions. Brand matches “welmity”; language follows the registered page URL, not user identity. Only compare periods with comparable coverage.</p>
  <article><b>First-party organic tags · {b.organic??'Unavailable'}</b><p>Unexpired website enquiries with matching source and organic medium, UTC. Not a conversion rate or proof of causation.</p></article>
  {['date','page','query','brand','country','device','language'].map(k=>{
   const old=group(prior,k),values=[...group(current,k)].map(([label,v])=>{
     const p=old.get(k==='date'?addDays(label,-duration):label),delta=!b.limited&&p&&p.dates===v.dates?v.clicks-p.clicks:null;
    const opportunity=v.impressions>=100&&v.clicks/v.impressions<0.02;
    return {label,...v,delta,opportunity};
   }).sort((a,b)=>k==='date'?a.label.localeCompare(b.label):b.clicks-a.clicks);
   const shown=values.filter(r=>k!=='page'||view==='All'||(view==='Low CTR'?r.opportunity:r.delta!==null&&(view==='Growing'?r.delta>0:r.delta<0)));
   return <article key={k}><h2>{k==='date'?'Daily trend':k==='brand'?'Brand split · derived':k==='language'?'Page language · derived':'Top '+k+'s'}</h2>
    {k==='page'&&<label>Click movement · low CTR = ≥100 impressions and &lt;2%<select value={view} onChange={e=>show(e.target.value)}>{['All','Growing','Declining','Low CTR'].map(x=><option key={x}>{x}</option>)}</select></label>}
    {!shown.length?<p>Unavailable or no matching rows. <a target="_blank" rel="noreferrer" href={dashboard}>Inspect provider ↗</a></p>:shown.slice(0,50).map(r=><div className="ws-row" key={r.label}><b>{r.label}</b><span>{r.clicks} clicks · {r.impressions} impressions</span><span>CTR {r.ctr} · Position {r.position} · Δ clicks {r.delta??'—'} · {r.dates} dates</span></div>)}
   </article>;
  })}
  {api&&<article><h2>Provider observations · capture dates</h2>{!b.details.length&&<p>Unavailable. Choose a supported report or inspect the provider dashboard.</p>}{b.details.map((d,i)=><details key={i}><summary>{d.captured} · {d.report} · {d.path||d.Url||d.day}</summary><pre>{JSON.stringify(d,null,2)}</pre></details>)}</article>}
 </>;
}
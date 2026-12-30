'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useState} from 'react';
import {Bars} from './search-executive';
import {Summary,RegisterView,Distribution,Expand} from './search-kit';
import Link from 'next/link';
import type {DeskProps} from './search-desk';
import {stamp,deliveryOutcome as outcome,type Fields} from '../../lib/admin/search-model';
import {moduleHref} from './command-navigation';

function Facts({values}:{values:Fields}){return <dl>{Object.entries(values).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
const providers=[['Google Search Console · URL inspection','https://search.google.com/search-console?resource_id=sc-domain%3Awelmity.com'],['Bing Webmaster Tools · URL inspection','https://www.bing.com/webmasters/urlinspection?siteUrl=https%3A%2F%2Fwww.welmity.com']];
export function SearchReports({board,section,filter,run,request}:DeskProps){
 const {policy,ledger,metrics,rows,issues,rights,links}=board;
 const origin=policy.Origin;
 const visible=rows.filter(r=>!filter||[r.path,r.kind,r.name,r.reason,r.title,r.clinical,...r.types].join(' ').toLowerCase().includes(filter));
 const findings=issues.filter(i=>Object.values(i).join(' ').toLowerCase().includes(filter));
 const inventory={Path:(r:typeof rows[number])=>r.path,Type:(r:typeof rows[number])=>r.kind,Status:(r:typeof rows[number])=>r.reason};
 return <>
  {section==='settings'&&<Summary values={{IndexNow:metrics.IndexNow,Pending:metrics.Pending,'Canonical policy':policy['Canonical policy'],Access:rights.includes('write')?'Editor':'Read only'}}/>}
  {section==='technical'&&!board.inspected&&<Summary values={{Scope:'Registered sources',Inspection:rights.includes('inspect')?'Ready':'Restricted',Crawl:'Local only'}}/>}
  {['schema','indexing','content','pages'].includes(section)||board.inspected?<Summary values={{Registered:metrics['Registered paths'],Published:metrics['Published projection'],Eligible:metrics['Index eligible'],...(section==='schema'?{'Complete graphs':metrics['Schema complete']??'Run detailed checks'}:section==='content'||board.inspected?{Findings:metrics['Source findings']??'Run detailed checks'}:{'Sitemap candidates':metrics['Sitemap candidates']})}}/>:null}
  {section==='overview'&&<Summary values={{Published:metrics['Published projection'],Eligible:metrics['Index eligible'],Findings:metrics['Source findings'],IndexNow:metrics.IndexNow}}/>}
  {section==='international'&&<Summary values={{Editions:board.editions.length,Live:board.editions.filter(e=>e.live).length,Current:board.editions.filter(e=>e.current).length,Eligible:board.editions.filter(e=>e.eligible).length}}/>}
  {['overview','international'].includes(section)&&<details><summary>Translation readiness · {metrics['Translation: Live editions']} live editions</summary>
   <p>Bundled text is a starting point. Current saves match the English source and the saved text fingerprint. Filled fields do not clear review or publication holds.</p>
   <div className="ws-stats">{Object.entries(metrics).filter(([key])=>key.startsWith('Translation: ')).map(([key,value])=><div key={key}><strong>{value}</strong><span>{key.slice(13)}</span></div>)}</div>
   <p>Check page and shared controls before review. Only verified public equivalents count as live.</p>
   <div className="ws-tools">{section==='overview'&&links['search-international']&&<a href={moduleHref('search-international')}>Inspect language editions →</a>}{links.translations&&<a href={moduleHref('translations')}>Open Translation Desk →</a>}</div>
  </details>}
  {section==='overview'&&<><h2>English release and search inventory</h2><p>Source inventory · not a crawl, traffic report or confirmation of indexing.</p>
   <div className="ws-stats">{Object.entries(metrics).filter(([key])=>!key.startsWith('Translation: ')).map(([key,value])=>{
    const target='search-'+(/translation|saved|published$/i.test(key)&&key!=='Published projection'?'international':/Clinical/.test(key)?'content':/Schema/.test(key)?'schema':/findings/.test(key)?'technical':/Index|sitemap|Pending/i.test(key)?'indexing':'pages');
    const ratio=/^(\d+)\/(\d+)$/.exec(value);const body=<><span>{key}</span><strong>{value}</strong>{ratio&&Number(ratio[2])>0&&<meter aria-label={key} value={Number(ratio[1])} max={Number(ratio[2])}/>}</>;
    return links[target]?<Link prefetch={false} href={moduleHref(target)} key={key}>{body}</Link>:<div key={key}>{body}</div>;
   })}</div></>}
  {['overview','indexing','settings'].includes(section)&&<Expand title="Runtime policy & delivery diagnostics"><Facts values={policy}/></Expand>}
  {section==='technical'&&<article><h2>Inspect registered sources</h2><p>Checks policy, related links, navigation, sitemap candidates, clinical expiry, translation revisions, schema and aliases. No external crawl. Missing registered inbound links are leads for manual review.</p>
   {rights.includes('inspect')?<button onClick={()=>run('inspect')}>Run inspection</button>:<p>Inspection permission required.</p>}</article>}
  {(section==='overview'||board.inspected||section==='content'&&metrics['Source findings']!=null||section==='redirects'&&findings.length>0)&&<article><h2>{section==='redirects'?'Redirect conflicts':'Source findings'} · {findings.length}</h2>
   <RegisterView title="findings" rows={findings} limit={section==='overview'?6:15} columns={{Path:r=>r.path,Finding:r=>r.issue,Remedy:r=>r.fix}} render={(i,n)=><div className="ws-row" key={n}><b>{i.path}</b><span>{i.issue}</span><span>{i.fix}</span></div>}/>
   {section==='overview'&&links['search-technical']&&<a href={moduleHref('search-technical')}>Open full inspection →</a>}
  </article>}
  {section==='content'&&<><article><h2>Topic inventory</h2>{board.distribution?<Bars counts={board.distribution}/>:<Distribution items={rows.map(r=>r.kind)}/>}</article><Expand title="Language coverage"><Facts values={board.languages}/></Expand>
   <article><h2>Editorial opportunities</h2><RegisterView title="opportunities" rows={board.opportunities.filter(o=>o.opportunity||!o.landing)} columns={{Keyword:r=>r.keyword,Landing:r=>r.landing||"Unassigned",Opportunity:r=>r.opportunity||""}} render={(o,n)=><div className="ws-row" key={n}><b>{o.keyword}</b><span>{o.landing||"Unassigned"}</span><span>{o.opportunity}</span></div>}/>
    <RegisterView title="unpublished" columns={inventory} rows={visible.filter(r=>!r.published)} render={r=><p key={r.path}>{r.path} · {r.reason}</p>}/>
    <p>Review source gaps with the relevant editorial team. No automatic publication.</p></article>
   <RegisterView title="content" query="" columns={inventory} facet={r=>r.kind} rows={visible} render={r=><article key={r.path}><small>{r.kind} · {r.path}</small><h3>{r.name}</h3><p>{r.reason} · Modified: {r.modified||'Not supplied'} · Clinical: {r.clinical||'Not applicable'} {r.expires&&' · Expires '+r.expires}</p><p>Consider linking to: {r.links.join(' · ')||'Review manually'}</p></article>}/></>}
  {section==='international'&&<><details><summary>Language coverage · load detailed checks to compare all languages</summary><Facts values={board.languages}/></details>{board.opportunities.length>0&&<details><summary>Private keyword assignments</summary>{board.opportunities.map((k,i)=><p key={i}>{k.keyword} · {k.market} → {k.landing||'Unassigned'}</p>)}</details>}</>}
  {section==='technical'&&board.inspected&&<details><summary>Registered inbound references</summary><RegisterView title="references" columns={{...inventory,Inbound:r=>r.inbound.join(" ")}} rows={visible.filter(r=>r.published)} render={r=><p key={r.path}>{r.path} ← {r.inbound.join(' · ')||'None registered'}</p>}/></details>}
  {section==='schema'&&<><p>Generated from the same WELMITY facilitator graph as public pages. Property checks are local, not provider certification.</p>
   <RegisterView title="graphs" columns={inventory} query="" facet={r=>!r.eligible?"Unavailable":!r.types.length?"Not checked":r.errors.length?"Needs review":"Complete"} rows={visible} render={r=><Expand key={r.path} title={r.path+" · "+(r.types.join(" / ")||r.reason)}>
    {r.eligible&&<><p>{r.errors.join(' · ')||'Inspect current graph below.'}</p><p>Page → WebSite → WELMITY (Organization). Inspect @id references below.</p>
     <div className="ws-tools"><a href={'https://validator.schema.org/#url='+encodeURIComponent(r.canonical)} rel="noreferrer" target="_blank">Schema validator ↗</a><a href={'https://search.google.com/test/rich-results?url='+encodeURIComponent(r.canonical)} rel="noreferrer" target="_blank">Rich Results Test ↗</a></div>
     <Graph path={r.path} request={request}/></>}</Expand>}/></>}
  {section==='indexing'&&ledger&&<><article><h2>IndexNow · {metrics.IndexNow}</h2>
   <p>Submission is not indexing. Search-engine indexing is unknown here. Open the verified property and inspect the canonical URL manually.</p>
   <div className="ws-tools">{[...providers,['Sitemap',origin+'/sitemap.xml'],['Robots',origin+'/robots.txt']].map(([label,url])=><a key={label} href={url} rel="noreferrer" target="_blank">{label} ↗</a>)}</div>
   <Facts values={{Integration:metrics.IndexNow,Queue:metrics.Queue,Pending:String(ledger.pending),'Prior acknowledgements awaiting comparison':String(ledger.checking),'Prepared changes':String(ledger.changed),Acknowledged:String(ledger.acknowledged),'Last successful delivery':policy['Last successful delivery'],'Next recovery':policy['Next scheduled recovery'],Failures:String(ledger.failures),Result:outcome(ledger.outcome),'Eligible from':stamp(ledger.due),Lease:ledger.busy?'Busy':'Idle'}}/>
   {(['retry','suspend'] as const).map(op=>rights.includes(op)&&<button key={op} disabled={!ledger.enabled||ledger.busy||op==='retry'&&(!ledger.failures||!ledger.pending||policy['IndexNow runtime']!=='Configured'||!(Date.parse(ledger.due)<=Date.now()))} onClick={()=>{if(confirm(`${op} IndexNow delivery?`))void run(op,{confirm:true})}}>{op==='retry'?'Retry due batch':'Suspend delivery'}</button>)}
   <h3>Queue · first 250</h3><RegisterView title="queue" rows={ledger.queue} facet={q=>q.claimed?'In progress':q.pending?'Pending':q.acknowledged?'Acknowledged':'Idle'} columns={{Path:q=>q.path,Pending:q=>q.pending??''}} render={q=><div className="ws-row" key={q.path}><b>{q.path}</b><span>{q.claimed?'In progress':q.pending?(q.acknowledged?'Recheck since ':'Pending since ')+stamp(q.pending):q.acknowledged?'Acknowledged fingerprint':'Idle'}</span></div>}/>
   <h3>Delivery history · latest 50 since migration 175</h3><RegisterView title="history" rows={ledger.history} columns={{Date:h=>h.occurred,Outcome:h=>outcome(h.outcome),URLs:h=>h.paths?.join(" ")??""}} render={(h,i)=><Expand key={i} title={stamp(h.occurred)+" · "+outcome(h.outcome)}><p>{h.paths?.join(", ")||"No paths supplied"}</p></Expand>}/></article>
   <article><h2>Sitemap · {metrics['Sitemap candidates']} candidates / {metrics['Active sitemap on canonical host']} active by policy</h2>
    <RegisterView title="sitemap" query="" columns={inventory} rows={visible} facet={r=>r.sitemap?"Candidate":"Not listed"} render={r=><div className="ws-row" key={r.path}>{r.canonical?<a href={r.canonical} target="_blank" rel="noreferrer">{r.path} ↗</a>:<b>{r.path}</b>}<span>{r.reason}</span><span>{r.sitemap?'Sitemap candidate':'Not listed'}</span></div>}/></article></>}
 </>;
}
function Graph({path,request}:{path:string;request:DeskProps['request']}){
 const [result,set]=useState<{schema:unknown;errors:string[]}>(),[error,warn]=useState(''),[retry,again]=useState(0);
 useSnapshotRead(silent=>{const ac=new AbortController();
  request('',{action:'search',page:'search-schema',op:'list',slice:'graph',path,fresh:retry>0},ac.signal).then(v=>{if(!ac.signal.aborted)set(v as {schema:unknown;errors:string[]})}).catch(e=>{if(silent)return;if(!ac.signal.aborted)warn(e.message)});
  return()=>ac.abort();
 },[path,request,retry],'search',true);
 return error?<p role="alert">{error}<button onClick={()=>{warn('');again(n=>n+1)}}>Retry graph</button></p>:result?<><p>{result.errors.join(' · ')||'No missing local properties detected.'}</p><pre>{JSON.stringify(result.schema,null,2)}</pre></>:<p role="status">Reading graph…</p>;
}
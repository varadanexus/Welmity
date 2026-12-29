import type {DeskProps} from './search-desk';
import type {Fields} from '../../lib/admin/search-model';
import {moduleHref} from './command-navigation';

function Facts({values}:{values:Fields}){return <dl>{Object.entries(values).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
const outcome=(code:number|null)=>code===null?'No result':code===204?'Unchanged · no submission':code===200||code===202?`Acknowledged · ${code}`:`Failed · ${code||'source / transport'}`;
const providers=[['Google Search Console · URL inspection','https://search.google.com/search-console?resource_id=sc-domain%3Awelmity.com'],['Bing Webmaster Tools · URL inspection','https://www.bing.com/webmasters/urlinspection?siteUrl=https%3A%2F%2Fwww.welmity.com']];
export function SearchReports({board,section,filter,run}:DeskProps){
 const {policy,ledger,metrics,rows,issues,rights,links}=board;
 const origin=policy.Origin;
 const visible=rows.filter(r=>[r.path,r.kind,r.name,r.reason,r.title,r.clinical,...r.types].join(' ').toLowerCase().includes(filter));
 const findings=issues.filter(i=>Object.values(i).join(' ').toLowerCase().includes(filter));
 const topics:Fields={};for(const r of rows)topics[r.kind]=String(Number(topics[r.kind]??0)+1);
 return <>
  {section==='overview'&&<><p>Source inventory · not a crawl, traffic report or confirmation of indexing. Saved translations count source matches, not linguistic acceptance.</p>
   <div className="ws-stats">{Object.entries(metrics).map(([key,value])=>{
    const target='search-'+(/translation|saved|published$/i.test(key)&&key!=='Published projection'?'international':/Clinical/.test(key)?'content':/Schema/.test(key)?'schema':/findings/.test(key)?'technical':/Index|sitemap|Pending/i.test(key)?'indexing':'pages');
    const body=<><strong>{value}</strong><span>{key}</span></>;
    return links[target]?<a href={moduleHref(target)} key={key}>{body}</a>:<div key={key}>{body}</div>;
   })}</div></>}
  {['overview','indexing','settings'].includes(section)&&<Facts values={policy}/>}
  {section==='technical'&&<article><h2>Inspect registered sources</h2><p>Checks policy, related links, navigation, sitemap candidates, clinical expiry, translation revisions, schema and aliases. No external crawl. Missing registered inbound links are leads for manual review.</p>
   {rights.includes('inspect')?<button onClick={()=>run('inspect')}>Run inspection</button>:<p>Inspection permission required.</p>}</article>}
  {(section==='overview'||board.inspected||section==='content'||section==='redirects')&&<article><h2>Source findings · {findings.length}</h2>
   {findings.slice(0,section==='overview'?6:undefined).map((i,n)=><div className="ws-row" key={n}><b>{i.path}</b><span>{i.issue}</span><span>{i.fix}</span></div>)}
   {!findings.length&&<p>No matching findings. External behavior not tested.</p>}
   {section==='overview'&&links['search-technical']&&<a href={moduleHref('search-technical')}>Open full inspection →</a>}
  </article>}
  {section==='content'&&<><h2>Topic inventory</h2><Facts values={topics}/><Facts values={board.languages}/>
   <article><h2>Editorial opportunities</h2>{board.opportunities.filter(o=>o.opportunity||!o.landing).map((o,n)=><p key={n}>{o.keyword} · {o.landing||'Unassigned'} · {o.opportunity}</p>)}
    {visible.filter(r=>!r.published).map(r=><p key={r.path}>{r.path} · {r.reason}</p>)}
    <p>Review source gaps with the relevant editorial team. No automatic publication.</p></article>
   {visible.map(r=><article key={r.path}><small>{r.kind} · {r.path}</small><h3>{r.name}</h3><p>{r.reason} · Modified: {r.modified||'Not supplied'} · Clinical: {r.clinical||'Not applicable'} {r.expires&&' · Expires '+r.expires}</p><p>Consider linking to: {r.links.join(' · ')||'Review manually'}</p></article>)}</>}
  {section==='international'&&<><Facts values={board.languages}/><p>Saved counts compare source revisions. Selected language checks draft fields and digest separately. Neither permits publication.</p>{board.opportunities.map((k,i)=><p key={i}>{k.keyword} · {k.market} → {k.landing||'Unassigned'}</p>)}</>}
  {section==='schema'&&<><p>Generated from the same WELMITY facilitator graph as public pages. Property checks are local, not provider certification.</p>
   {visible.map(r=><details key={r.path}><summary>{r.path} · {r.types.join(' / ')||r.reason}</summary>
    {r.schema!=null&&<><p>{r.errors.join(' · ')||'No missing local properties detected.'}</p><p>Page → WebSite → WELMITY (Organization). Inspect @id references below.</p>
     <div className="ws-tools"><a href={'https://validator.schema.org/#url='+encodeURIComponent(r.canonical)} rel="noreferrer" target="_blank">Schema validator ↗</a><a href={'https://search.google.com/test/rich-results?url='+encodeURIComponent(r.canonical)} rel="noreferrer" target="_blank">Rich Results Test ↗</a></div>
     <pre>{JSON.stringify(r.schema,null,2)}</pre></>}</details>)}</>}
  {section==='indexing'&&ledger&&<><article><h2>IndexNow · {metrics.IndexNow}</h2>
   <p>Submission is not indexing. Search-engine indexing is unknown here. Open the verified property and inspect the canonical URL manually.</p>
   <div className="ws-tools">{[...providers,['Sitemap',origin+'/sitemap.xml'],['Robots',origin+'/robots.txt']].map(([label,url])=><a key={label} href={url} rel="noreferrer" target="_blank">{label} ↗</a>)}</div>
   <Facts values={{Queue:String(ledger.pending),Failures:String(ledger.failures),Result:outcome(ledger.outcome),Due:ledger.due,Lease:ledger.busy?'Busy':'Idle'}}/>
   {(['retry','suspend'] as const).map(op=>rights.includes(op)&&<button key={op} disabled={!ledger.enabled||ledger.busy||op==='retry'&&(!ledger.failures||!ledger.pending||policy['IndexNow runtime']!=='Configured'||!(Date.parse(ledger.due)<=Date.now()))} onClick={()=>{if(confirm(`${op} IndexNow delivery?`))void run(op,{confirm:true})}}>{op==='retry'?'Retry due batch':'Suspend delivery'}</button>)}
   <h3>Queue · first 250</h3>{ledger.queue.map(q=><p key={q.path}>{q.path} · {q.claimed?'In progress':q.pending?'Pending since '+q.pending:q.acknowledged?'Acknowledged fingerprint':'Idle'}</p>)}
   <h3>Delivery history · latest 50 since migration 175</h3>{ledger.history.length?ledger.history.map((h,i)=><p key={i}>{h.occurred} · {outcome(h.outcome)} · {h.paths?.join(', ')}</p>):'No recorded batches.'}</article>
   <article><h2>Sitemap · {metrics['Sitemap candidates']} candidates / {metrics['Active sitemap on canonical host']} active by policy</h2>
    {visible.map(r=><div className="ws-row" key={r.path}>{r.canonical?<a href={r.canonical} target="_blank" rel="noreferrer">{r.path} ↗</a>:<b>{r.path}</b>}<span>{r.reason}</span><span>{r.sitemap?'Sitemap candidate':'Not listed'}</span></div>)}</article></>}
 </>;
}
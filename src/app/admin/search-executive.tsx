import Link from 'next/link';
import {moduleHref} from './command-navigation';
import {stamp,type SearchBoard} from '../../lib/admin/search-model';
import {Summary} from './search-kit';

export function Bars({counts}:{counts:Record<string,number>}){
 const total=Object.values(counts).reduce((a,b)=>a+b,0);
 return <div className="si-bars">{Object.entries(counts).map(([name,n])=><div key={name}><span>{name}</span><meter aria-label={name} value={n} max={Math.max(1,total)}/><strong>{n}</strong></div>)}</div>;
}
export function Executive({board:b}:{board:SearchBoard}){
 const m=b.metrics;
 const tasks=[['search-indexing','Failed deliveries',m.Failures],['search-backlinks','Outreach due',m['Outreach due']],['search-keywords','Keyword opportunities',m.Opportunities],['search-technical','Outside release',m['Outside release']]].filter(([id,,v])=>b.links[id]&&Number(v)>0);
 return <><Summary values={{Registered:m['Registered paths'],Published:m['Published projection'],'Release eligible':m['Index eligible'],'Sitemap candidates':m['Sitemap candidates']}}/>
 <small>Public projection and release policy · not a crawl or proof of indexing. Open Strategy Overview for source validation.</small>
 <div className="sj-grid"><article><h2>Publication by language</h2>{b.distribution?<Bars counts={b.distribution}/>:<p>Coverage unavailable</p>}</article>
 <article><h2>Priority actions</h2>{tasks.map(([id,label,v])=><p key={id}><Link href={moduleHref(id)} prefetch={false}>{label} · {v} →</Link></p>)}
 {b.links['search-technical']&&<p>Technical checks · {m['Outside release']??'Unavailable'} outside release policy. <Link href={moduleHref('search-technical')} prefetch={false}>Inspect links and metadata →</Link></p>}
 {b.links['search-backlinks']&&<p>Acquired links · {m.Acquired??'Unavailable'} / {m.Backlinks??'Unavailable'} registered</p>}
 {b.links['search-keywords']&&<p>Keyword opportunities · {m.Opportunities??'Unavailable'}</p>}
 <h3>IndexNow · {m.IndexNow}</h3><p>{m.Queue} · {m.Pending} pending · {m.Failures} failures</p><small>Last successful delivery · {b.policy['Last successful delivery']}</small></article></div>
 {b.pulse&&<><h2>Latest stored API observations</h2><div className="sj-grid">{b.pulse.map(p=><article key={p.provider}><h3>{p.provider} · {p.state}</h3><b>{p.day??'No observation available'}</b>
 <dl><div><dt>Clicks</dt><dd>{p.clicks??'—'}</dd></div><div><dt>Impressions</dt><dd>{p.impressions??'—'}</dd></div></dl>
 <small>Last successful sync · {stamp(p.last)}</small><small>Sample updated · {stamp(p.updated)}</small></article>)}</div></>}
 </>;
}
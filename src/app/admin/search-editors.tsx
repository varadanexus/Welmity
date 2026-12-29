import {useMemo,useState} from 'react';
import {RegisterView,Summary,useDraft} from './search-kit';
import {locales,contactLanguages,localeOf} from '../../lib/locales';
import {defaults,keywordFields,pageFields,redirectFields,regionalFields,settingsFields,type Fields,type Saved} from '../../lib/admin/search-model';
import type {DeskProps} from './search-desk';

const labels:Fields={primary:'Primary keyword',secondary:'Secondary keywords',intent:'Search intent',socialTitle:'Social title',socialDescription:'Social description',canonical:'Canonical URL · blank or self',market:'Target market · private',attribution:'Observation source',observed:'Observed on',landing:'Landing page',freshnessDays:'Freshness window · days',titleLimit:'Title target · characters',descriptionLimit:'Description target · characters',code:'HTTP status',group:'Keyword group',cluster:'Topic cluster'};
const empty:Fields={};
function collision(row:Saved,records:Saved[]){
 const d=row.data;
 const normalize=(x:string)=>x.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
 return d.status==='Active'&&d.landing&&records.some(({data:x})=>x.status==='Active'&&x.landing&&x.landing!==d.landing&&['keyword','language','market','intent'].every(k=>normalize(d[k])===normalize(x[k])));
}
export function SearchEditors({section,board,filter,run,history}:DeskProps){
 const {records,rows,rights,paths,editions}=board;
 const pages=section==='pages',intl=section==='international',keywords=section==='keywords',redirects=section==='redirects',settings=section==='settings';
 const fields=pages?pageFields:intl?regionalFields:keywords?keywordFields:redirects?redirectFields:settingsFields;
 const scope='search-'+section+(intl?':'+editions[0]?.lang:'')+'/';
 const [selected,select]=useDraft(scope+'selected',settings?'inspection':''),[draft,edit]=useDraft<Fields|undefined>(scope+'data',undefined),[alias,setAlias]=useDraft(scope+'alias','');
 const [selection,snapshot]=useState<Record<string,{source:string;version:number}>>({});
 const [bulk,pick]=useState<string[]>([]),[shared,change]=useState<Fields>({}),[csv,importText]=useState('');
 const byId=useMemo(()=>new Map(records.map(r=>[r.id,r])),[records]);
 const current=byId.get(selected),edition=editions.find(r=>r.url===selected);
 const [base,remember]=useDraft<{version:number;source?:string}|undefined>(scope+'base',undefined);
 const row=rows.find(r=>r.path===(edition?.path??selected));
 const initial:Fields=settings?defaults:keywords?{language:'en',priority:'Normal',status:'Active'}:pages?{mode:'Automatic'}:redirects?{code:'307',status:'Suspended'}:empty;
 const data:Fields=draft??current?.data??initial;
 const choices:Record<string,string[]>={mode:['Automatic','Manual'],language:Object.keys(locales),priority:['Low','Normal','High'],status:keywords?['Active','Archived']:['Suspended','Active'],code:['307','308'],landing:['',...paths],destination:['',...rows.filter(r=>r.eligible&&paths.includes(r.path)).map(r=>r.path)]};
 const writable=rights.includes('write')&&(!pages||!!row?.eligible&&paths.includes(selected))&&(!intl||!!edition);
 function open(id:string,value?:Fields){if((draft||alias)&&!confirm('Discard the current unsaved changes?'))return;remember(undefined);select(id);edit(value);setAlias('');}
 function update(value:Fields){if(!base)remember({version:current?.version??0,source:row?.source});edit(value)}
 const match=(...values:string[])=>values.join(' ').toLowerCase().includes(filter);
 const show=(!!selected&&(!pages||!!row))||keywords||redirects;
 const stale=current?.data.source&&current.data.source!==row?.source;
 const manual=pages&&data.mode==='Manual';
 const title=manual&&data.title?data.title+(/\bwelmity\b/i.test(data.title)?'':' | WELMITY'):row?.title;
 return <>
  {(keywords||redirects)&&<Summary values={{Records:records.length,Active:records.filter(r=>r.data.status==='Active').length,...(keywords?{Unassigned:records.filter(r=>!r.data.landing).length}:{Suspended:records.filter(r=>r.data.status==='Suspended').length}),Access:writable?'Editor':'Read only'}}/>}
  {keywords&&<article><h2>Research notebook</h2><p>Internal only · 28 December 2026 · suggestion wording and competitor formats, not demand or rankings. Competitor pairings are planning prompts.</p>
   {board.opportunities.length>0&&<details><summary>Competitor observations · private</summary>{board.opportunities.map((o,i)=><div className="ws-row" key={i}><b>{o.competitor}</b><span>{o.opportunity}</span>{writable&&<button onClick={()=>open('',{...o,language:'en',priority:'Normal',status:'Active'})}>Review keyword draft</button>}</div>)}</details>}
   {rights.includes('import')&&<details><summary>Import CSV · 1–25 records</summary><p>Use the exact header below. UTF-8, YYYY-MM-DD, language code, Low / Normal / High, Active / Archived. Leave landing blank for an opportunity. Keep the JSON request under 20,000 characters.</p><pre>{keywordFields.join(',')}</pre>
    <input type="file" aria-label="CSV file" accept=".csv,text/csv" onChange={async e=>{const file=e.target.files?.[0];if(file)importText(await file.slice(0,85000).text())}}/>
    <textarea aria-label="CSV content" rows={5} value={csv} onChange={e=>importText(e.target.value)}/><button disabled={!csv||csv.length>19500} onClick={()=>run('import',{csv})}>Import as new records</button></details>}
  </article>}
  {redirects&&<article><h2>Canonical aliases</h2><p>Only /legacy-slug or registered retired paths, pointing directly to a released English page. Use 307 for temporary moves and 308 for permanent moves. Confirm retirement before activation. Queries are not forwarded.</p></article>}
  {pages&&rights.includes('bulk')&&<details><summary>Bulk edit · {bulk.length} selected</summary><p>Only populated planning fields replace saved values. Public metadata is unchanged.</p>{['intent','secondary'].map(k=><label key={k}>{labels[k]}<input value={shared[k]??''} maxLength={300} onChange={e=>change({...shared,[k]:e.target.value})}/></label>)}<button disabled={!bulk.length} onClick={()=>run('bulk',{items:bulk.map(id=>({id,data:shared,...selection[id]}))})}>Apply to selection</button></details>}
  <div className={settings?'':'ws-split'}>
   {!settings&&<article className="ws-list"><h2>{keywords?'Keyword register':redirects?'Redirects':intl?'Page equivalents':'Registered pages'}</h2>
    {(redirects||keywords)&&rights.includes('write')&&<button onClick={()=>open('')}>+ New record</button>}
    {pages&&<RegisterView title="pages" query="" facet={r=>r.manual?"Manual":"Automatic"} columns={{Path:r=>r.path,Title:r=>r.title,Eligibility:r=>r.reason}} rows={rows.filter(r=>match(r.path,r.name,r.reason,r.title,...Object.values(byId.get(r.path)?.data??{})))} render={r=><div className="ws-pick" key={r.path}>
     {rights.includes('bulk')&&r.eligible&&paths.includes(r.path)&&<input aria-label={'Select '+r.path} type="checkbox" checked={bulk.includes(r.path)} onChange={e=>{if(e.target.checked)snapshot({...selection,[r.path]:{source:r.source,version:byId.get(r.path)?.version??0}});pick(e.target.checked?[...bulk,r.path]:bulk.filter(p=>p!==r.path))}}/>}
     <button aria-pressed={selected===r.path} onClick={()=>open(r.path)}>{r.path}<small>{r.reason} · {r.manual?'Manual':'Automatic'}</small></button></div>}/>}
    {intl&&<RegisterView title="editions" query="" columns={{Path:r=>r.url,Status:r=>r.status,Missing:r=>String(r.missing)}} facet={r=>r.live?"Live":"Not live"} rows={editions.filter(r=>match(r.url,r.title,r.status,r.live?'live':'blocked'))} render={r=><button key={r.url} aria-pressed={selected===r.url} onClick={()=>open(r.url)}>{r.url}<small>{r.status} · {r.live?'Live':'Not live'}<br/>{r.current?'Saved':'Bundle'}: {r.total-r.missing}/{r.total} fields · {r.missing} missing</small></button>}/>}
    {(keywords||redirects)&&<RegisterView title="records" query="" columns={{Name:r=>r.data.keyword||r.id,Status:r=>r.data.status,Changed:r=>r.changed}} facet={r=>r.data.status} rows={records.filter(r=>match(r.id,...Object.values(r.data),keywords?contactLanguages[localeOf(r.data.language)]:''))} render={r=><button key={r.id} aria-pressed={selected===r.id} onClick={()=>open(r.id)}>{keywords?r.data.keyword:r.id}<small>{r.data.status} · {keywords?`${contactLanguages[localeOf(r.data.language)]} · ${r.data.priority} · ${r.data.landing||'Unassigned'}`:`${r.data.code} → ${r.data.destination}`}</small>{keywords&&collision(r,records)&&<strong>Possible cannibalization</strong>}</button>}/>}
   </article>}
   <article>{!show?<p>Select a record to inspect its eligibility and details.</p>:<>
    <h2>{settings?'Inspection preferences':selected&&keywords?current?.data.keyword:selected||'New record'}</h2>
    {settings&&<p>Editorial thresholds only. These do not change production activation, provider credentials, release lists or robots rules.</p>}
    {row&&pages&&<><p>{row.reason} · {row.manual?'Manual active':'Automatic active'} · {row.sitemap?'Sitemap candidate':'Not listed'}</p>
     <div className="ws-preview"><small>Search preview · illustrative</small><span>{row.canonical||'No canonical emitted'}</span><strong>{title||row.name}</strong>{manual?data.description:row.description}</div>
     <p>Social · {manual?data.socialTitle||title:row.socialTitle} — {manual?data.socialDescription||data.description:row.socialDescription}</p><p>Related links to consider: {row.links.join(' · ')||'Review manually'}</p>
     {writable&&<p>Manual mode applies public title, description and social copy to this revision only. Do not add medical claims, private information or targeting. Blank social fields inherit search copy.</p>}</>}
    {edition&&<><p>{contactLanguages[localeOf(edition.lang)]} · {edition.status} · {edition.live?'Live':'Not live'} · {edition.eligible?'Eligible':'Indexing blocked'}</p>
     <p>Bundled: {edition.total-edition.bundleMissing}/{edition.total} fields · {edition.current?`Saved: ${edition.total-edition.missing}/${edition.total} fields`:'No current save'}</p>
     {!edition.enabled&&<p>Language publication disabled.</p>}{edition.holds.length>0&&<><b>Publication holds</b><ul>{edition.holds.map(h=><li key={h}>{h}</li>)}</ul></>}
     <p dir="auto">{edition.title} {edition.description}</p><p>Canonical: {edition.canonical||'None'} · hreflang: {Object.entries(edition.alternates).map(([k,v])=>k+': '+v).join(' · ')||'None'}</p><p>Private regional brief only. Apply localized copy through Translation Desk, including all review gates.</p></>}
    {stale&&<p role="alert">Source changed. Reconcile this revision before saving.</p>}
    {(!pages||row?.eligible)&&<form onSubmit={e=>{
     e.preventDefault();if(!writable)return;
     if((manual||redirects&&data.status==='Active')&&!confirm('Apply these public-facing changes?'))return;
     void run('write',{id:redirects&&!selected?alias:selected,version:base?.version??current?.version??0,source:base?base.source:row?.source,data,confirm:true});
    }}><fieldset disabled={!writable}>
     {redirects&&!selected&&<label>Source path<input required placeholder="/legacy-slug" value={alias} onChange={e=>setAlias(e.target.value)}/></label>}
     <div className="ws-fields">{fields.map(k=><label key={k}>{labels[k]??k[0].toUpperCase()+k.slice(1)}
      {choices[k]?<select value={data[k]??''} onChange={e=>update({...data,[k]:e.target.value})}>{choices[k].map(v=><option key={v} value={v}>{k==='language'?contactLanguages[localeOf(v)]:v||'—'}</option>)}</select>:
       <input dir="auto" type={k==='observed'?'date':settings?'number':'text'} placeholder={k==='canonical'?row?.canonical:undefined} maxLength={300} value={data[k]??''} onChange={e=>update({...data,[k]:e.target.value})}/>}
     </label>)}</div>{writable&&<button type="submit">{manual?'Apply manual metadata':'Save revision'}</button>}
    </fieldset></form>}
    {current&&<><button onClick={()=>run('history',{id:selected})}>Revision history · v{current.version}</button>{history.filter(h=>h.id===selected).map(h=><details key={h.version}><summary>v{h.version} · {h.changed}</summary><pre>{JSON.stringify(h.data,null,2)}</pre></details>)}</>}
   </>}</article>
  </div>
 </>;
}

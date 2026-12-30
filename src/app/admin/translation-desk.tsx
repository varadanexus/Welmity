'use client';
import {useResumeRead} from './use-safe-refresh';
import {useEffect,useState} from 'react';
import {locales,direction,contactLanguages,localeOf} from '../../lib/locales';
import type {Board,Detail,Tile,Words} from '../../lib/translation';
import {missingFields} from '../../lib/translation';
import dynamic from 'next/dynamic';
const EditionPreview=dynamic(()=>import('../../components/edition-body').then(m=>m.EditionPage));
import {publicPaths} from '../../lib/server/search-config.mjs';
const PreviewShell=dynamic(()=>import('../../components/site-chrome'));
import './translation-desk.css';

type Payload=Record<string,unknown>;
const key=({path,source,version}:Tile)=>({path,source,version});
const statuses=['Missing','Draft','Outdated','Reviewed','Clinically reviewed','Approved','Published','Withdrawn'];
export default function TranslationDesk({request}:{request:(path:string,body:Payload,signal?:AbortSignal)=>Promise<unknown>}){
 const [lang,language]=useState('ar'),[board,set]=useState<Board>(),[entry,open]=useState<Detail>(),[copy,edit]=useState<Words>({});
 const [busy,wait]=useState(true),[message,tell]=useState(''),[query,find]=useState(''),[status,filter]=useState(''),[category,group]=useState(''),[page,go]=useState(0);
 const [selected,pick]=useState<string[]>([]),[comparison,compare]=useState<Words>(),[preview,show]=useState(false),[terms,glossary]=useState('');
 const call=(op:string,data:Payload={})=>request('',{action:'translations',lang,op,...data});
 useResumeRead(async signal=>{
  try{
   const next=await request('',{action:'translations',lang,op:'list'},signal) as Board;
   if(!signal.aborted){set(next);glossary(old=>old===JSON.stringify(board?.terms,null,2)?JSON.stringify(next.terms,null,2):old)}
  }catch(e){if(!signal.aborted&&[401,403].includes((e as {status?:number}).status??0)){set(undefined);open(undefined);glossary('')}}
 },!busy&&!entry&&!selected.length&&terms===JSON.stringify(board?.terms,null,2),'translations');
 function load(b:Board){set(b);glossary(JSON.stringify(b.terms,null,2));pick([]);open(undefined);compare(undefined);show(false)}
 useEffect(()=>{
  const ac=new AbortController();wait(true);set(undefined);open(undefined);tell('');go(0);group('');filter('');find('');
  request('',{action:'translations',lang,op:'list'},ac.signal).then(v=>{if(!ac.signal.aborted)load(v as Board)}).catch(e=>{if(!ac.signal.aborted)tell(e.message)}).finally(()=>{if(!ac.signal.aborted)wait(false)});
  return()=>ac.abort();
 },[lang,request]);
 async function task(work:()=>Promise<void>){wait(true);tell('');try{await work()}catch(e){if([401,403].includes((e as {status?:number}).status??0)){set(undefined);open(undefined)}tell((e as Error).message)}finally{wait(false)}}
 function save(op:string,data:Payload={}){void task(async()=>{await call(op,{...entry&&key(entry),...data});load(await call('list') as Board);tell('Saved. Register refreshed.')})}
 const rows=board?.rows??[],has=(k:string)=>board?.rights.includes(k),enabled=!!board?.enabled.includes(lang);
 const matches=rows.filter(r=>(!status||r.status===status)&&(!category||r.category===category)&&[r.path,r.title].join(' ').toLowerCase().includes(query.toLowerCase()));
 const picked=rows.filter(r=>selected.includes(r.path)),items=picked.map(key),categories=[...new Set(rows.map(r=>r.category))];
 const dirty=!!entry&&JSON.stringify(copy)!==JSON.stringify(entry.copy);
 const missing=entry?missingFields(entry.original,copy):[];
 const blocked=!!entry&&(missing.length>0||entry.gaps.length>0||entry.status==='Outdated');
 const confirmAction=(op:string,data:Payload={})=>{if(window.confirm(op==='medical'?'I am the original qualified clinical reviewer and have verified clinical accuracy, safety and references in this language.':op==='review'?'I have verified the full English page, controls, consent and linguistic equivalence.':'Confirm '+op+' for the exact selected revision(s)?'))save(op,{...data,attest:true})};
 return <article className="wt-desk"><h2>Translations</h2><p role="status">{busy?'Loading…':message}</p><fieldset disabled={busy}>
 <label>Language · English is the permanent default<select value={lang} onChange={e=>{if(!dirty||confirm('Discard edits?'))language(e.target.value)}}>{Object.entries(locales).filter(([k])=>k!=='en').map(([k,v])=><option key={k} value={k}>{contactLanguages[localeOf(k)]} · {v} · {board?.enabled.includes(k)?'Enabled':'Disabled'}</option>)}</select></label>
 {board&&!entry&&<><div>{has('languages')&&<button onClick={()=>confirmAction('languages',{enabled:!enabled,settings:board.settings})}>{enabled?'Disable':'Enable'} language</button>} </div>
 <p>{rows.filter(r=>r.version&&r.status!=='Outdated').length}/{rows.length} current saves · {rows.filter(r=>r.status==='Outdated').length} outdated · {rows.filter(r=>['Reviewed','Clinically reviewed','Approved'].includes(r.status)).length} reviewed · {rows.filter(r=>r.status==='Published').length} marked published · {enabled?'Language enabled':'Language blocked'} · drafts are never public</p>
 <div className="wt-row">{categories.map(c=><button key={c} onClick={()=>{group(c);go(0)}}>{c} · {rows.filter(r=>r.category===c&&r.status==='Published').length}/{rows.filter(r=>r.category===c).length}</button>)}</div>
 <details><summary>Glossary · English term → preferred translation</summary><textarea aria-label="Glossary JSON" rows={7} readOnly={!has('write')} value={terms} onChange={e=>glossary(e.target.value)}/>{has('write')&&<button onClick={()=>{try{save('terms',{settings:board.settings,terms:JSON.parse(terms)})}catch{tell('Invalid JSON')}}}>Save terminology</button>}</details>
 <div className="wt-row"><input type="search" aria-label="Search pages" placeholder="Title or path" value={query} onChange={e=>{find(e.target.value);go(0)}}/><select aria-label="Category" value={category} onChange={e=>{group(e.target.value);go(0)}}><option value="">All categories</option>{categories.map(k=><option key={k}>{k}</option>)}</select><select aria-label="Status" value={status} onChange={e=>{filter(e.target.value);go(0)}}><option value="">All statuses</option>{statuses.map(k=><option key={k}>{k}</option>)}</select></div>
  {matches.slice(page*12,page*12+12).map(r=><div className="wt-row" key={r.path}><input type="checkbox" aria-label={'Select '+r.path} checked={selected.includes(r.path)} disabled={selected.length>=25&&!selected.includes(r.path)} onChange={e=>pick(e.target.checked?[...selected,r.path]:selected.filter(x=>x!==r.path))}/><button onClick={()=>task(async()=>{const d=await call('open',key(r)) as Detail;open(d);edit(d.copy)})}>{r.title} · {r.path}</button><strong>{!r.version?'Bundle only':r.status==='Draft'?'Saved draft':r.status}</strong><span>{r.status==='Outdated'?'Replacement preview · ':''}{r.total-r.missing.length}/{r.total} fields · {r.missing.length} missing · {r.gaps.length} publication holds</span></div>)}
 <button disabled={!page} onClick={()=>go(page-1)}>Previous</button> {page+1} / {Math.max(1,Math.ceil(matches.length/12))} <button disabled={(page+1)*12>=matches.length} onClick={()=>go(page+1)}>Next</button>
 <p>{selected.length} selected · {selected.join(', ')}</p>
 {has('assign')&&<form className="wt-row" onSubmit={e=>{e.preventDefault();confirmAction('assign',{items,...Object.fromEntries(new FormData(e.currentTarget))})}}>{['translator','reviewer'].map(k=><label key={k}>{k}<select name={k} required defaultValue=""><option value="">Select staff</option>{board.people.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>)}<button disabled={!items.length}>Assign · resets review</button></form>}
 {has('publish')&&<button disabled={!items.length||!enabled||picked.some(r=>(board.owner?!['Draft','Reviewed','Clinically reviewed','Approved'].includes(r.status)||!r.version:r.status!=='Approved')||r.missing.length||r.gaps.length)} onClick={()=>confirmAction('publish',{items})}>{board.owner?'Publish complete selection':'Publish approved selection'}</button>}</>}
 {entry&&board&&<><button onClick={()=>{if(!dirty||confirm('Discard edits?')){open(undefined);compare(undefined);show(false)}}}>Back to register</button>
 <h3>{entry.status} · v{entry.version} · <a target="_blank" rel="noreferrer" href={entry.path}>Full English source ↗</a></h3>
 <p>Translator: {board.people.find(p=>p.id===entry.translator)?.name||(!entry.translator?'Unassigned':entry.translator===board.me?'You':'Assigned')} · Reviewer: {board.people.find(p=>p.id===entry.reviewer)?.name||(!entry.reviewer?'Unassigned':entry.reviewer===board.me?'You':'Assigned')}</p>
 <p>{entry.total-missing.length}/{entry.total} registered fields filled. {missing.length>0&&'Missing: '+missing.join(', ')} {entry.gaps.length>0&&'Publication blocked: '+entry.gaps.join('; ')}</p>
 {board.owner&&<p>Save the complete translation, then publish directly. Assignment and reviews are optional. Withdraw a live edition before editing.</p>}
 {board.owner&&!entry.medical&&entry.reviewer===board.me&&entry.status==='Draft'&&<button disabled={blocked||dirty} onClick={()=>{if(confirm('I am competent in this language and have checked this entire nonclinical edition, controls and consent against the English source. Approve this revision?'))save('ownerReview',{competent:true,attest:true})}}>Owner linguistic review and approval</button>}
 <details><summary>Preferred terminology</summary>{Object.entries(board.terms).map(([k,v])=><p key={k}>{k} → <bdi>{v}</bdi></p>)}</details>
 <button onClick={()=>show(!preview)}>Toggle preview</button>
 {entry.status==='Outdated'&&<p>Source changed. The editor shows a fresh draft. Compare prior saved text in revision history before saving.</p>}
 {preview&&entry.previewData&&<article onAuxClickCapture={e=>e.preventDefault()} onClickCapture={e=>{if((e.target as Element).closest('a')){e.preventDefault();e.stopPropagation()}}} onSubmitCapture={e=>e.preventDefault()} lang={lang} dir={direction(lang)} onClick={e=>{if((e.target as Element).closest('a'))e.preventDefault()}}>
 <PreviewShell edition={{lang,root:entry.path,words:copy,preview:true,links:{},routes:entry.previewData.routes,hidden:entry.previewData.hidden}}>
 <EditionPreview key={lang+entry.path+entry.source} data={entry.previewData} fixed={publicPaths.includes(entry.path)}/>
 </PreviewShell></article>}
 <details><summary>Revision history · select to compare</summary>{entry.history.map(h=><button key={h.version} onClick={()=>compare(h.copy)}>v{h.version} {h.operation} {h.occurred}</button>)}{entry.history.length>=10&&<button onClick={()=>task(async()=>{const more=await call('open',{...key(entry),before:entry.history.at(-1)?.version}) as Detail;open({...entry,history:[...entry.history,...more.history]})})}>Older</button>}<button onClick={()=>compare(undefined)}>Show English</button></details>
 {Object.entries(entry.original).map(([k,v])=><div key={k} className="wt-pair"><div><strong>{k}</strong><p dir="auto">{comparison?comparison[k]:v}</p></div><textarea aria-label={k} lang={lang} dir={direction(lang)} readOnly={!has('write')||entry.status==='Published'} rows={k==='body'?9:3} value={copy[k]??''} onChange={e=>edit({...copy,[k]:e.target.value})}/></div>)}
 <button onClick={()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({lang,...key(entry),copy},null,2)],{type:'application/json'}));a.download=lang+'-draft.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}}>Export JSON</button>
 {has('write')&&entry.source&&entry.status!=='Published'&&<><label>Import draft JSON<input type="file" accept="application/json" onChange={e=>{const f=e.target.files?.[0];if(f)void task(async()=>{
  if(f.size>240*1024)throw Error('Draft file exceeds 240 KiB.');
  const x=JSON.parse(await f.text());
  if(!x||x.lang!==lang||x.path!==entry.path||x.source!==entry.source||x.version!==entry.version||!x.copy||typeof x.copy!=='object'||Array.isArray(x.copy)||Object.keys(x.copy).length!==Object.keys(entry.original).length||Object.keys(entry.original).some(k=>!Object.hasOwn(x.copy,k)||typeof x.copy[k]!=='string'))throw Error('Incompatible draft');
  edit(x.copy);
 })}}/></label><button onClick={()=>save('write',{copy})}>Save draft · reset approvals</button></>}
 {['review','medical','approve','publish','withdraw'].map(op=>has(op==='medical'?'approve':op)&&(op!=='medical'||entry.medical)&&<button disabled={dirty||blocked&&op!=='withdraw'} key={op} onClick={()=>confirmAction(op)}>{op==='medical'?'Clinical sign-off':op}</button>)}</>}
 </fieldset></article>;
}
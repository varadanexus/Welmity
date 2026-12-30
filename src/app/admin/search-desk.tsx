'use client';
import {useResumeRead} from './use-safe-refresh';
import {Activity,useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {Drafts,Loading,Summary} from './search-kit';
import {Executive} from './search-executive';
import {searchSession,searchHttp} from './search-session';
import type {Request} from '../../lib/admin/intelligence';
import {modules} from '../../lib/admin/modules';
import {locales,contactLanguages,localeOf} from '../../lib/locales';
import type {Saved,SearchBoard} from '../../lib/admin/search-model';
import {SearchEditors} from './search-editors';
import {SearchReports} from './search-reports';
import Intelligence from './search-intelligence';
import {moduleHref,departmentItems,type CommandActor} from './command-navigation';
import './search-desk.css';

type Payload=Record<string,unknown>;
export type DeskProps={request:Request;section:string;board:SearchBoard;filter:string;run:(op:string,body?:Payload)=>Promise<void>;history:Saved[]};
export default function SearchDesk({page,actor}:{page:string;actor:CommandActor}){
 const [drafts]=useState(()=>new Map<string,unknown>());
 const session=useMemo(()=>searchSession(searchHttp,drafts),[drafts]);
 const [visited,remember]=useState([page]);
 if(!visited.includes(page))remember([...visited,page]);
 return <Drafts.Provider value={drafts}>{visited.map(id=><Activity key={id||'home'} mode={id===page?'visible':'hidden'}>
  {!id?<Home actor={actor} request={session}/>:['search-backlinks','search-competitors','search-performance'].includes(id)?<Intelligence page={id} request={session}/>:<CoreDesk page={id} request={session}/>}
 </Activity>)}</Drafts.Provider>;
}
function Home({actor,request}:{actor:CommandActor;request:Request}){
 const items=departmentItems(actor,'search'),allowed=items.some(i=>i.id==='search-overview');
 const [board,set]=useState<SearchBoard>(),[error,warn]=useState(''),[refresh,reload]=useState(0),[busy,wait]=useState(allowed);
 useEffect(()=>{
  if(!allowed)return;
  const ac=new AbortController();
  request('',{action:'search',page:'search-overview',op:'list',slice:'home',fresh:!!refresh},ac.signal).then(v=>{if(!ac.signal.aborted){set(v as SearchBoard);warn('')}}).catch(e=>{if(!ac.signal.aborted)warn(e.message)}).finally(()=>{if(!ac.signal.aborted)wait(false)});
  return ()=>ac.abort();
 },[allowed,request,refresh]);
 return <section className="ws-search si"><header><div><small>DIGITAL EXPERIENCE</small><h1>Search &amp; SEO Overview</h1>Publication, discovery and private research</div></header>
 {error&&<p role="alert">{error}</p>}{busy&&!board&&<Loading/>}
 {board&&<>{board.issues.map(i=><p key={i.issue} role="status">{i.issue}. {i.fix}</p>)}<Executive board={board}/></>}
 <details open={!allowed}><summary>Quick navigation</summary><div className="si-home">{['Strategy','Discovery','Governance'].map(group=>{const pages=items.filter(i=>i.group===group);return pages.length?<article key={group}><h2>{group}</h2>{pages.map(i=><Link key={i.id} prefetch={false} href={i.href}>{i.label}<span>→</span></Link>)}</article>:null})}</div></details></section>;
}
function CoreDesk({page,request}:{page:string;request:(path:string,body:Payload,signal?:AbortSignal)=>Promise<unknown>}){
 const section=page.slice(7),title=modules.find(m=>m[0]===page)?.[1];
 const [board,set]=useState<SearchBoard>(),[busy,wait]=useState(true),[error,warn]=useState(''),[message,notify]=useState('');
 const [history,versions]=useState<Saved[]>([]),[language,choose]=useState('ar'),[query,filter]=useState(''),[epoch,reset]=useState(0);
 const lock=useRef(false),flight=useRef<AbortController|null>(null),active=useRef(false);
 useEffect(()=>{active.current=true;return()=>{active.current=false;flight.current?.abort()}},[]);
 const paged=['schema','pages','indexing','content'].includes(section);
 const [range,move]=useState({offset:0,term:''}),[deep,details]=useState(false),[retry,again]=useState(0);
 const [updating,loading]=useState(false);
 const slice=deep?'details':section==='overview'?'summary':'list';
 useResumeRead(async signal=>{
  try{
   const next=await request('',{action:'search',page,op:'list',lang:language,slice,...range,fresh:true},signal);
   if(!signal.aborted&&!lock.current)set(next as SearchBoard);
  }catch(e){if(!signal.aborted&&[401,403].includes((e as {status?:number}).status??0)){set(undefined);versions([])}}
 },!busy&&!updating&&!deep&&!board?.inspected&&['overview','schema','pages','indexing','content'].includes(section),JSON.stringify([page,language,range,slice]));
 useEffect(()=>{
  if(lock.current||section==='technical'&&board?.inspected)return;
  const controller=new AbortController(),signal=controller.signal;flight.current=controller;
  if(!board)wait(true);else loading(true);
  const args={action:'search',page,op:'list',lang:language,slice,...range,fresh:retry>0};
  request('',args,signal).then(value=>{if(!signal.aborted){set(value as SearchBoard);warn('')}}).catch(e=>{if(!signal.aborted)warn(e.message)}).finally(()=>{if(!signal.aborted){wait(false);loading(false)}});
  return ()=>controller.abort();
 },[page,language,request,range,slice,retry]);
 async function run(op:string,body:Payload={}){
  if(busy||lock.current)return;lock.current=true;flight.current?.abort();loading(false);
  wait(true);warn('');notify('');
  const call=(operation:string,args:Payload={})=>{
   const read=['list','history','inspect'].includes(operation);
   if(read&&!active.current)throw new DOMException('Cancelled','AbortError');
   const signal=read?(flight.current=new AbortController()).signal:undefined;
   return request('',{...args,action:'search',op:operation,page,lang:language},signal);
  };
  let committed=false;
  try{
   if(op==='history'){versions((await call(op,body) as {rows:Saved[]}).rows);return;}
   if(!['list','inspect'].includes(op)){await call(op,body);committed=true;if(!active.current){set(undefined);versions([]);reset(v=>v+1);return}}
   set(await call(op==='inspect'?'inspect':'list',{fresh:true,slice,...range}) as SearchBoard);versions([]);if(committed)reset(v=>v+1);
   notify(committed?'Change recorded.':op==='inspect'?'Inspection complete.':'Updated.');
  }catch(e){if(committed||[401,403].includes((e as {status:number}).status))set(undefined);if((e as Error).name!=='AbortError')warn((committed?'Saved. Refresh before continuing. ':'')+(e instanceof Error?e.message:'Request unavailable.'))}finally{lock.current=false;wait(false)}
 }
 const props=board&&{section,board,request,filter:paged?range.term.toLowerCase():query.trim().toLowerCase(),run,history};
 return <section className="ws-search si" aria-busy={busy}>
  <header><div><small>SEARCH & SEO　/　{board?.policy['Search build']??'EMS'}</small><h1>{title}</h1></div>
   </header>
  {error&&<p role="alert">{error} <button onClick={()=>board?.inspected?run('inspect'):again(n=>n+1)}>Retry read</button></p>}<div className="si-notice" aria-live="polite">{busy?'Updating workspace…':updating?'Refreshing…':message}</div>{busy&&!board&&<Loading/>}
  {props&&board&&<fieldset disabled={busy}>
   {section==='overview'&&!board.metrics['Source findings']&&board.issues.map(i=><p key={i.issue} role="status">{i.issue}. {i.fix}</p>)}
    {!['settings','overview'].includes(section)&&<div className="ws-tools">
    {section==='international'&&<label>Edition<select value={language} onChange={e=>{set(undefined);versions([]);wait(true);warn('');choose(e.target.value)}}>{Object.entries(locales).filter(([k])=>k!=='en').map(([k,v])=><option key={k} value={k}>{contactLanguages[localeOf(k)]} · {v}</option>)}</select></label>}
    {(section!=='technical'||board.inspected)&&<label>Filter inventory<input type="search" value={query} onChange={e=>filter(e.target.value)} placeholder={paged?"Search all · press Enter":"Search records"} onKeyDown={e=>{if(paged&&e.key==="Enter"){e.preventDefault();move({term:query.trim(),offset:0})}}}/></label>}
    {paged&&<button onClick={()=>move({term:query.trim(),offset:0})}>Search all</button>}
    {['content','international','technical'].includes(section)&&['clinical-editorial','translations','search-keywords'].map(id=>board.links[id]&&<a key={id} href={moduleHref(id)}>{board.links[id]} ↗</a>)}
   </div>}
   {paged&&board.total!=null&&<div className="sj-range"><span>{range.term&&`“${range.term}” · `}Source window · {board.total?(board.offset??0)+1:0}–{(board.offset??0)+board.rows.length} of {board.total}</span><button disabled={updating||!board.offset} onClick={()=>move({...range,offset:Math.max(0,(board.offset??0)-60)})}>Previous 60</button><button disabled={updating||(board.offset??0)+60>=board.total} onClick={()=>move({...range,offset:(board.offset??0)+60})}>Next 60</button></div>}
   {['overview','international','content','schema','indexing','pages'].includes(section)&&<button disabled={updating} onClick={()=>{move({offset:0,term:''});filter('');details(v=>!v)}}>{deep?'Return to summary':'Load detailed source checks'}</button>}
   {section==='overview'&&!board.metrics['Source findings']?<><Summary values={{Published:board.metrics['Published projection'],'Release eligible':board.metrics['Index eligible'],Opportunities:board.metrics.Opportunities,'Open competitor actions':board.metrics['Open competitors']}}/><article><h2>Strategy priorities</h2><p>Review intent, coverage gaps and editorial assignments. Load detailed source checks for language readiness and technical findings.</p><div className="ws-tools">{['search-keywords','search-content','search-backlinks','search-competitors','search-technical'].map(id=>board.links[id]&&<Link key={id} prefetch={false} href={moduleHref(id)}>{board.links[id]} →</Link>)}</div></article></>:<SearchReports {...props}/>}
   {['keywords','pages','international','settings','redirects'].includes(section)&&<SearchEditors key={epoch+language} {...props}/>}
  </fieldset>}
 </section>;
}
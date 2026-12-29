'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {Drafts,Loading,Summary} from './search-kit';
import {searchSession} from './search-session';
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
export type DeskProps={section:string;board:SearchBoard;filter:string;run:(op:string,body?:Payload)=>Promise<void>;history:Saved[]};
export default function SearchDesk({page,request,actor}:{page:string;request:Request;actor:CommandActor}){
 const [drafts]=useState(()=>new Map<string,unknown>());
 const session=useMemo(()=>searchSession(request,drafts),[request,drafts]);
 if(!page)return <Home actor={actor} request={session}/>;
 if(page==='search-performance')return <Intelligence key={page} page={page} request={request}/>;
 return <Drafts.Provider value={drafts}>{['search-backlinks','search-competitors'].includes(page)?<Intelligence key={page} page={page} request={session}/>:<CoreDesk key={page} page={page} request={session}/>}</Drafts.Provider>;
}
function Home({actor,request}:{actor:CommandActor;request:Request}){
 const items=departmentItems(actor,'search'),allowed=items.some(i=>i.id==='search-overview');
 const [board,set]=useState<SearchBoard>(),[error,warn]=useState(''),[refresh,reload]=useState(0),[busy,wait]=useState(allowed);
 useEffect(()=>{
  if(!allowed)return;
  const ac=new AbortController();
  request('',{action:'search',page:'search-overview',op:'list',slice:'home',fresh:!!refresh},ac.signal).then(v=>{if(!ac.signal.aborted)set(v as SearchBoard)}).catch(e=>{if(!ac.signal.aborted)warn(e.message)}).finally(()=>{if(!ac.signal.aborted)wait(false)});
  return ()=>ac.abort();
 },[allowed,request,refresh]);
 return <section className="ws-search si"><header><div><small>DIGITAL EXPERIENCE</small><h1>Search &amp; SEO Overview</h1>Publication, discovery and private research</div>{allowed&&<button disabled={busy} onClick={()=>{wait(true);warn('');reload(v=>v+1)}}>{busy?'Updating…':'Refresh'}</button>}</header>
 {error&&<p role="alert">{error}</p>}{busy&&!board&&<Loading/>}
 {board&&<Summary values={{'Search build':board.policy['Search build'],IndexNow:board.metrics.IndexNow,'Pending URLs':board.metrics.Pending,'Last delivery':board.policy['Last delivery result']}}/>}
 <div className="si-home">{['Strategy','Discovery','Governance'].map(group=>{const pages=items.filter(i=>i.group===group);return pages.length?<article key={group}><h2>{group}</h2>{pages.map(i=><Link key={i.id} prefetch={false} href={i.href}>{i.label}<span>→</span></Link>)}</article>:null})}</div></section>;
}
function CoreDesk({page,request}:{page:string;request:(path:string,body:Payload,signal?:AbortSignal)=>Promise<unknown>}){
 const section=page.slice(7),title=modules.find(m=>m[0]===page)?.[1];
 const [board,set]=useState<SearchBoard>(),[busy,wait]=useState(true),[error,warn]=useState(''),[message,notify]=useState('');
 const [history,versions]=useState<Saved[]>([]),[language,choose]=useState('ar'),[query,filter]=useState(''),[epoch,reset]=useState(0);
 const lock=useRef(false);
 useEffect(()=>{
  const controller=new AbortController(),signal=controller.signal;
  request('',{action:'search',page,op:'list',lang:language},signal).then(value=>{if(!signal.aborted)set(value as SearchBoard)}).catch(e=>{if(!signal.aborted)warn(e.message)}).finally(()=>{if(!signal.aborted)wait(false)});
  return ()=>controller.abort();
 },[page,language,request]);
 async function run(op:string,body:Payload={}){
  if(busy||lock.current)return;lock.current=true;
  wait(true);warn('');notify('');
  const call=(operation:string,args:Payload={})=>request('',{...args,action:'search',op:operation,page,lang:language});
  let committed=false;
  try{
   if(op==='history'){versions((await call(op,body) as {rows:Saved[]}).rows);return;}
   if(!['list','inspect'].includes(op)){await call(op,body);committed=true;}
   set(await call(op==='inspect'?'inspect':'list',{fresh:true}) as SearchBoard);versions([]);if(committed)reset(v=>v+1);
   notify(committed?'Change recorded.':op==='inspect'?'Inspection complete.':'Updated.');
  }catch(e){if(committed||[401,403].includes((e as {status:number}).status))set(undefined);warn((committed?'Saved. Refresh before continuing. ':'')+(e instanceof Error?e.message:'Request unavailable.'))}finally{lock.current=false;wait(false)}
 }
 const props=board&&{section,board,filter:query.trim().toLowerCase(),run,history};
 return <section className="ws-search si" aria-busy={busy}>
  <header><div><small>SEARCH & SEO　/　{board?.policy['Search build']??'EMS'}</small><h1>{title}</h1></div>
   <button disabled={busy} onClick={()=>run(section==='technical'&&board?.inspected?'inspect':'list')}>Refresh</button></header>
  {error&&<p role="alert">{error}</p>}<div className="si-notice" aria-live="polite">{busy?'Updating workspace…':message}</div>{busy&&!board&&<Loading/>}
  {props&&board&&<fieldset disabled={busy}>
    {!['settings','overview'].includes(section)&&<div className="ws-tools">
    {section==='international'&&<label>Edition<select value={language} onChange={e=>{set(undefined);versions([]);wait(true);warn('');choose(e.target.value)}}>{Object.entries(locales).filter(([k])=>k!=='en').map(([k,v])=><option key={k} value={k}>{contactLanguages[localeOf(k)]} · {v}</option>)}</select></label>}
    {(section!=='technical'||board.inspected)&&<label>Filter inventory<input type="search" value={query} onChange={e=>filter(e.target.value)} placeholder="Search records"/></label>}
    {['content','international','technical'].includes(section)&&['clinical-editorial','translations','search-keywords'].map(id=>board.links[id]&&<a key={id} href={moduleHref(id)}>{board.links[id]} ↗</a>)}
   </div>}
   <SearchReports {...props}/>
   {['keywords','pages','international','settings','redirects'].includes(section)&&<SearchEditors key={epoch+language} {...props}/>}
  </fieldset>}
 </section>;
}
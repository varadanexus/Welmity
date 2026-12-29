'use client';
import {useEffect,useState} from 'react';
import {modules} from '../../lib/admin/modules';
import {locales,contactLanguages,localeOf} from '../../lib/locales';
import type {Saved,SearchBoard} from '../../lib/admin/search-model';
import {SearchEditors} from './search-editors';
import {SearchReports} from './search-reports';
import Intelligence from './search-intelligence';
import {moduleHref} from './command-navigation';
import './search-desk.css';

type Payload=Record<string,unknown>;
export type DeskProps={section:string;board:SearchBoard;filter:string;run:(op:string,body?:Payload)=>Promise<void>;history:Saved[]};
export default function SearchDesk({page,request}:{page:string;request:(path:string,body:Payload,signal?:AbortSignal)=>Promise<unknown>}){
 if(['search-performance','search-backlinks','search-competitors'].includes(page))return <Intelligence key={page} page={page} request={request}/>;
 return <CoreDesk page={page} request={request}/>;
}
function CoreDesk({page,request}:{page:string;request:(path:string,body:Payload,signal?:AbortSignal)=>Promise<unknown>}){
 const section=page.slice(7),title=modules.find(m=>m[0]===page)?.[1];
 const [board,set]=useState<SearchBoard>(),[busy,wait]=useState(true),[error,warn]=useState(''),[message,notify]=useState('');
 const [history,versions]=useState<Saved[]>([]),[language,choose]=useState('ar'),[query,filter]=useState(''),[epoch,reset]=useState(0);
 useEffect(()=>{
  const controller=new AbortController(),signal=controller.signal;
  request('',{action:'search',page,op:'list',lang:language},signal).then(value=>{if(!signal.aborted)set(value as SearchBoard)}).catch(e=>{if(!signal.aborted)warn(e.message)}).finally(()=>{if(!signal.aborted)wait(false)});
  return ()=>controller.abort();
 },[page,language,request]);
 async function run(op:string,body:Payload={}){
  if(busy)return;
  wait(true);warn('');notify('');
  const call=(operation:string,args:Payload={})=>request('',{...args,action:'search',op:operation,page,lang:language});
  let committed=false;
  try{
   if(op==='history'){versions((await call(op,body) as {rows:Saved[]}).rows);return;}
   if(!['list','inspect'].includes(op)){await call(op,body);committed=true;}
   set(await call(op==='inspect'?'inspect':'list') as SearchBoard);versions([]);reset(v=>v+1);
   notify(committed?'Change recorded.':op==='inspect'?'Inspection complete.':'Updated.');
  }catch(e){warn((committed?'Change saved; refresh failed. ':'')+(e instanceof Error?e.message:'Request unavailable.'))}finally{wait(false)}
 }
 const props=board&&{section,board,filter:query.trim().toLowerCase(),run,history};
 return <section className="ws-search" aria-busy={busy}>
  <header><div><small>SEARCH & SEO　/　{board?.policy['Search build']??'EMS'}</small><h1>{title}</h1></div>
   <button disabled={busy} onClick={()=>run(section==='technical'&&board?.inspected?'inspect':'list')}>Refresh</button></header>
  {error&&<p role="alert">{error}</p>}<div aria-live="polite">{busy?'Reading workspace…':message}</div>
  {props&&board&&<fieldset disabled={busy}>
   {!['settings','overview'].includes(section)&&<div className="ws-tools">
    {section==='international'&&<label>Edition<select value={language} onChange={e=>{set(undefined);versions([]);wait(true);warn('');choose(e.target.value)}}>{Object.entries(locales).filter(([k])=>k!=='en').map(([k,v])=><option key={k} value={k}>{contactLanguages[localeOf(k)]} · {v}</option>)}</select></label>}
    <label>Filter inventory<input type="search" value={query} onChange={e=>filter(e.target.value)} placeholder="Search records"/></label>
    {['content','international','technical'].includes(section)&&['clinical-editorial','translations','search-keywords'].map(id=>board.links[id]&&<a key={id} href={moduleHref(id)}>{board.links[id]} ↗</a>)}
   </div>}
   <SearchReports {...props}/>
   {['keywords','pages','international','settings','redirects'].includes(section)&&<SearchEditors key={epoch+language} {...props}/>}
  </fieldset>}
 </section>;
}
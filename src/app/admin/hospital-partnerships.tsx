'use client';
import {useEffect,useRef,useState} from 'react';
import {page,stages} from '../../lib/admin/partnership';
import {canRead,moduleHref,type CommandActor} from './command-navigation';
import {changed,useResumeRead} from './use-safe-refresh';
import PartnershipEditor from './partnership-editor';
import './partnership.css';

export type Row=Record<string,unknown>;
export type Result={rows:Row[];item:Row;id:string;more:boolean;lines:string[]};
export type Call=(body:Row,signal?:AbortSignal)=>Promise<Result>;
type Props={actor:CommandActor;request:(path?:string,body?:Row,signal?:AbortSignal)=>Promise<unknown>;denied:()=>void};
export const text=(x:unknown)=>Array.isArray(x)?x.join(', '):String(x??'');
export const label=(x:string)=>x.replaceAll('_',' ').replace(/([A-Z])/g,' $1').replace(/^./,v=>v.toUpperCase());
export function useData(call:Call,body:Row|null){
 const key=JSON.stringify(body),[attempt,retry]=useState(0),[error,setError]=useState(''),[value,set]=useState<{key:string;result:Result}>();
 const current=useRef(call);current.current=call;
 useEffect(()=>{
  const ac=new AbortController();setError('');
  if(key!=='null')void current.current(JSON.parse(key),ac.signal).then(result=>{if(!ac.signal.aborted)set({key,result})}).catch(e=>{if(!ac.signal.aborted)setError(e.message||'Unable to load section.')});
  return ()=>ac.abort();
 },[key,attempt]);
 const data=value?.key===key?value.result:undefined;
 return {data,rows:data?.rows??[],retry:()=>retry(x=>x+1),status:error?<p role="alert">{error} <button onClick={()=>retry(x=>x+1)}>Retry section</button></p>:body&&!data?<p role="status">Retrieving records…</p>:null};
}
export function Pager({offset,set,more}:{offset:number;set:(n:number)=>void;more?:boolean}){return <div className="pt-bar"><button disabled={!offset} onClick={()=>set(offset-25)}>Previous</button>Page {1+offset/25}<button disabled={!more} onClick={()=>set(offset+25)}>Next</button></div>}
export default function Partnerships(props:Props){return <Desk key={JSON.stringify([props.actor.id,props.actor.permissions,(props.actor as CommandActor&{emsRevision?:string}).emsRevision])} {...props}/>}
function Desk({actor,request,denied}:Props){
 const [site,scope]=useState(''),[all,include]=useState(false),[view,show]=useState('Overview'),[id,open]=useState(''),[q,search]=useState(''),[query,apply]=useState(''),[stage,filter]=useState(''),[dimension,group]=useState(''),[metric,choose]=useState(''),[sort,order]=useState('created_at'),[asc,direction]=useState(false),[offset,set]=useState(0),[selection,select]=useState<string[]>([]),[columns,configure]=useState(['hospital','stage','city','managers','renewal','follow_up']),[error,note]=useState(''),[blocked,block]=useState(false);
 const pending=useRef(new Map<string,Promise<Result>>()),cache=useRef(new Map<string,{until:number;value:Result}>());
 const can=(k:string)=>actor.is_owner||actor.permissions.includes(page+'.'+k);
 useEffect(()=>{const slug=new URLSearchParams(location.search).get('hospital');if(slug){scope(slug);include(true);show('Register')}},[]);
 useEffect(()=>{const t=setTimeout(()=>apply(q),250);return ()=>clearTimeout(t)},[q]);
 const call:Call=async(body,signal)=>{
  const key=JSON.stringify(body),safe=['list','overview'].includes(String(body.op)),hit=cache.current.get(key);
  if(safe&&hit&&hit.until>Date.now())return hit.value;
  const prior=pending.current.get(key);if(safe&&prior)return prior;
  const job=request('',{...body,action:page},AbortSignal.any([AbortSignal.timeout(20000),...(signal?[signal]:[])])).then(x=>x as Result).catch(e=>{
   if([401,403].includes(e.status)){cache.current.clear();pending.current.clear();block(true);denied()}
   throw e;
  });
  if(safe){pending.current.set(key,job);signal?.addEventListener('abort',()=>{if(pending.current.get(key)===job)pending.current.delete(key)},{once:true})}
  try{const value=await job;if(safe&&pending.current.get(key)===job){if(cache.current.size>6)cache.current.clear();cache.current.set(key,{until:Date.now()+10000,value})}return value}
  finally{if(pending.current.get(key)===job)pending.current.delete(key)}
 };
 const overview=view==='Overview',body={site,all,q:query,stage,dimension,label:metric,sort,asc,offset};
 const {data,rows,status,retry}=useData(call,blocked?null:overview?{op:'overview',site,all}:{...body,op:'list'});
 function reload(){cache.current.clear();pending.current.clear();retry()}
 useResumeRead(reload,!id&&!blocked,page);
 function drill(k='',v=''){group(k);choose(v);filter(k==='Lifecycle'?v:'');set(0);search('');apply('');show('Register')}
 const fields=['hospital','city','state','groups','specialties','types','stage','managers','starts','expires','renewal','follow_up','provenance'];
 async function download(){try{
  const result=await call({op:'export',selection,all:true});const out=result.rows.map(r=>Object.fromEntries(['id','name',...fields].map(k=>[k,k==='id'?'WLM-PT-'+r.id:r[k]])));
  const url=URL.createObjectURL(new Blob([JSON.stringify(out,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='partnership-register.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }catch(e){note((e as Error).message)}}
 if(blocked)return <p>Partnership access unavailable.</p>;
 const card=(k:string,v:string)=> <button className="pt-card" key={k+v} onClick={()=>drill(k,v)}><strong>{text(rows.find(x=>x.k===k&&x.label===v)?.n??0)}</strong>{v}</button>;
 return <section className="pt"><header><small>HOSPITAL MANAGEMENT · PHASE 3</small><h1>Partnership Management</h1><div className="pt-bar">{['Overview','Register','Pipeline'].map(k=><button key={k} aria-pressed={view===k} onClick={()=>show(k)}>{k}</button>)}{can('create')&&<button className="pt-gold" onClick={()=>open('new')}>＋ New relationship</button>}</div></header>
 <div className="pt-bar">{site&&<button onClick={()=>{scope('');set(0)}}>Hospital filter ×</button>}<label><input type="checkbox" checked={all} onChange={e=>{include(e.target.checked);set(0);select([])}}/> Include non-genuine / unclassified records</label></div>
 {status}{error&&<p role="alert">{error}</p>}
 {overview?data&&<><p>Counts by contractual scope. Hospitals without a scope appear once under their recorded status. Unknown is not a confirmed non-partner.</p><div className="pt-grid">{['Relationships','Upcoming renewal','Overdue renewal','Overdue follow-up',...(can('financial')?['Terms agreed']:[])].map(v=>card('Reminders',v))}{[...stages,'Unknown','Pending classification'].map(v=>card('Lifecycle',v))}</div>
 {['Group','State','City','Specialty','Manager','Acquired','Converted'].map(k=><section key={k}><h3>{k} · {['Acquired','Converted'].includes(k)?'last 12 months':'top 25'}</h3><div className="pt-bar">{rows.filter(x=>x.k===k).map(x=>card(k,text(x.label)))}{!rows.some(x=>x.k===k)&&'No matching activity.'}</div></section>)}</>:<>
 <div className="pt-bar"><input aria-label="Search register" placeholder="Hospital, reference, scope…" value={q} onChange={e=>{search(e.target.value);set(0)}}/><select aria-label="Stage" value={stage} onChange={e=>{filter(e.target.value);set(0)}}><option value="">All statuses</option>{[...stages,'Unknown','Pending classification'].map(x=><option key={x}>{x}</option>)}</select>{metric&&<button onClick={()=>drill()}>{metric} ×</button>}<select aria-label="Sort" value={sort} onChange={e=>{order(e.target.value);set(0)}}>{['created_at','hospital','name','stage','city','state','expires','renewal','follow_up'].map(x=><option key={x} value={x}>{label(x)}</option>)}</select><button onClick={()=>direction(!asc)}>{asc?'Ascending':'Descending'}</button></div>
 <details><summary>Visible columns</summary>{fields.map(k=><label key={k}><input type="checkbox" checked={columns.includes(k)} onChange={e=>configure(e.target.checked?[...columns,k]:columns.filter(x=>x!==k))}/>{label(k)} </label>)}</details>
 <div className="pt-bar"><button onClick={()=>select(Array.from(new Set([...selection,...rows.map(x=>text(x.id)).filter(Boolean)])).slice(0,100))}>Select page</button><button onClick={()=>select([])}>Clear ({selection.length})</button>{can('export')&&<button disabled={!selection.length} onClick={download}>Export selected</button>}</div>
 {data&&!rows.length&&<p>No matching relationships. Check filters or start a new discussion.</p>}
 <div className="pt-scroll">{(view==='Pipeline'?Array.from(new Set(rows.map(x=>text(x.stage)))):['']).map(lane=><section key={lane}>{lane&&<h3>{lane}</h3>}<table><thead><tr><th>Relationship</th>{columns.map(x=><th key={x}>{label(x)}</th>)}<th>Actions</th></tr></thead><tbody>{rows.filter(x=>!lane||x.stage===lane).map(r=>{const key=text(r.id);return <tr key={key||text(r.site)}><td>{key&&<><input type="checkbox" checked={selection.includes(key)} onChange={e=>select(e.target.checked?[...selection,key].slice(0,100):selection.filter(x=>x!==key))}/><button onClick={()=>open(key)}>WLM-PT-{key}</button></>} {text(r.name)}{r.provenance!=='genuine'&&<b> · {text(r.provenance)}</b>}{!!r.late&&<b> · Follow-up overdue</b>}{!!r.upcoming&&<b> · Renewal due</b>}</td>{columns.map(k=><td key={k}>{text(r[k])||'—'}</td>)}<td>{canRead(actor,'hospitals')&&<a href={moduleHref('hospitals')+'&hospital='+encodeURIComponent(text(r.site))} target="_blank" rel="noopener">Profile ↗</a>}{can('create')&&<button onClick={()=>open('new:'+r.site)}>New scope</button>}</td></tr>})}</tbody></table></section>)}</div><Pager offset={offset} set={set} more={data?.more}/></>}
 {id&&<PartnershipEditor key={id} id={id} site={id.split(':')[1]||site} actor={actor} call={call} can={can} close={()=>open('')} saved={key=>{reload();changed(page);open(key)}}/>}</section>;
}
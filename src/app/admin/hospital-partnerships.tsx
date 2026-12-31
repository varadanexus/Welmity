'use client';
import {useEffect,useRef,useState} from 'react';
import {page,stages} from '../../lib/admin/partnership';
import {canRead,moduleHref,type CommandActor} from './command-navigation';
import {changed,useResumeRead} from './use-safe-refresh';
import PartnershipEditor from './partnership-editor';
import './partnership.css';
import {RegisterRow,SelectionTools,useSelectionMode} from './responsive-register';
import './partnership-guide.css';
import {Portfolio,Board} from './partnership-portfolio';

export type Row=Record<string,unknown>;
export type Result={revision:number;commercialVersion?:{version:number;model:string;state:string};rows:Row[];item:Row;id:string;more:boolean;lines:string[]};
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
 const [initial,start]=useState(0),[receipt,confirmSave]=useState('');
 const [site,scope]=useState(''),[all,include]=useState(false),[view,show]=useState('Overview'),[id,open]=useState(''),[q,search]=useState(''),[query,apply]=useState(''),[stage,filter]=useState(''),[dimension,group]=useState(''),[metric,choose]=useState(''),[sort,order]=useState('created_at'),[asc,direction]=useState(false),[offset,set]=useState(0),[selection,select]=useState<string[]>([]),[columns,configure]=useState(['hospital','stage','city','managers','renewal','follow_up']),[error,note]=useState(''),[blocked,block]=useState(false);
 const pending=useRef(new Map<string,Promise<Result>>()),cache=useRef(new Map<string,{until:number;value:Result}>());
 const can=(k:string)=>actor.is_owner||actor.permissions.includes(page+'.'+k);
 useEffect(()=>{const params=new URLSearchParams(location.search),slug=params.get('hospital'),key=params.get('partnership')?.replace(/^WLM-PT-0*/i,'');if(slug){scope(slug);include(true);show('Register')}if(key&&/^\d{1,17}$/.test(key))open(key)},[]);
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
 const mode=useSelectionMode(()=>select([]));
 const pageIds=rows.map(r=>text(r.id)).filter(Boolean);
 const chooseRows=(keys:string[],on:boolean)=>select(on?Array.from(new Set([...selection,...keys])).slice(0,100):selection.filter(x=>!keys.includes(x)));
 function reload(){cache.current.clear();pending.current.clear();retry()}
 useResumeRead(reload,!id&&!blocked,page);
 function drill(k='',v=''){group(k);choose(v);filter(k==='Lifecycle'?v:'');set(0);search('');apply('');show('Register')}
 const fields=['hospital','hospital_id','city','state','groups','specialties','types','stage','managers','starts','expires','renewal','follow_up','provenance'];
 async function download(){try{
  const result=await call({op:'export',selection,all:true});const out=result.rows.map(r=>Object.fromEntries(['id','name',...fields].map(k=>[k,k==='id'?reference(r.id):r[k]])));
  const url=URL.createObjectURL(new Blob([JSON.stringify(out,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='partnership-register.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }catch(e){note((e as Error).message)}}
 if(blocked)return <p>Partnership access unavailable.</p>;
 const transition=(key:string)=>{start(12);open(key)};
 return <section className="pt"><header><small>HOSPITAL MANAGEMENT · PHASE 3</small><h1>Partnership Management</h1><div className="pt-bar">{['Overview','Register','Pipeline'].map(k=><button key={k} aria-pressed={view===k} onClick={()=>show(k)}>{k}</button>)}{can('create')&&<button className="pt-gold" onClick={()=>open('new')}>＋ New relationship</button>}</div></header>
 <div className="pt-bar">{site&&<button onClick={()=>{scope('');set(0)}}>Hospital filter ×</button>}<label><input type="checkbox" checked={all} onChange={e=>{include(e.target.checked);set(0);select([])}}/> Include non-genuine / unclassified records</label></div>
 {status}{error&&<p role="alert">{error}</p>}
 {overview?data&&<Portfolio rows={rows} financial={can('financial')} drill={drill}/>:<>

 <div className="pt-bar"><input aria-label="Search register" placeholder="Hospital, reference, scope…" value={q} onChange={e=>{search(e.target.value);set(0)}}/><select aria-label="Stage" value={stage} onChange={e=>{filter(e.target.value);set(0)}}><option value="">All statuses</option>{[...stages,'Unknown','Pending classification'].map(x=><option key={x}>{x}</option>)}</select>{metric&&<button onClick={()=>drill()}>{metric} ×</button>}<select aria-label="Sort" value={sort} onChange={e=>{order(e.target.value);set(0)}}>{['created_at','hospital','name','stage','city','state','expires','renewal','follow_up'].map(x=><option key={x} value={x}>{label(x)}</option>)}</select><button onClick={()=>direction(!asc)}>{asc?'Ascending':'Descending'}</button></div>
 {view==='Register'&&<details><summary>Visible columns</summary>{fields.map(k=><label key={k}><input type="checkbox" checked={columns.includes(k)} onChange={e=>configure(e.target.checked?[...columns,k]:columns.filter(x=>x!==k))}/>{label(k)} </label>)}</details>}
 {can('export')&&<SelectionTools mode={mode} count={selection.length} limit={100} page={!!pageIds.length&&pageIds.every(k=>selection.includes(k))} onPage={on=>chooseRows(pageIds,on)}><button onClick={()=>select([])}>Clear</button><button onClick={download}>Export selected</button></SelectionTools>}
 {data&&!rows.length&&<p>No matching relationships. Check filters or start a new discussion.</p>}
 {view==='Pipeline'?<Board rows={rows} stage={stage} open={open} transition={['edit','suspend','terminate'].some(can)?transition:undefined}/>:<div className="er-list" role="list" aria-label="Relationships">{rows.map(r=>{const key=text(r.id);return <RegisterRow key={key||text(r.site)} kind="partnership" name={columns.includes('hospital')?text(r.hospital):''} reference={key?reference(key):text(r.hospital_id)} scope={text(r.name)||'Not classified'} open={key?()=>open(key):undefined}
 columns={columns.filter(k=>k!=='hospital')} label={label} render={k=>text(r[k])||'—'}
 choice={key&&mode.active&&can('export')?{checked:selection.includes(key),disabled:selection.length>=100&&!selection.includes(key),change:on=>chooseRows([key],on)}:undefined}
 alerts={<>{r.provenance!=='genuine'&&!!r.provenance&&<span>{text(r.provenance)}</span>}{!!r.late&&<span>Follow-up overdue</span>}{!!r.upcoming&&<span>Renewal due</span>}</>}
 actions={<>{canRead(actor,'hospitals')&&<a href={moduleHref('hospitals')+'&hospital='+encodeURIComponent(text(r.site))} target="_blank" rel="noopener">Hospital ↗</a>}{can('create')&&<button onClick={()=>open('new:'+r.site)}>New scope</button>}</>}/>})}</div>}<Pager offset={offset} set={set} more={data?.more}/></>}
 {id&&<PartnershipEditor receipt={receipt} initial={initial} key={id} id={id} site={id.split(':')[1]||site} actor={actor} call={call} can={can} close={()=>{start(0);confirmSave('');open('')}} saved={(key,message,target)=>{if(key!==id){start(target);confirmSave(message);open(key)}reload();changed(page)}}/>}</section>;
}
export function reference(id:unknown){return 'WLM-PT-'+String(id).padStart(6,'0')}
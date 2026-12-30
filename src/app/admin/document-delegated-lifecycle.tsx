'use client';
import {useResumeRead} from './use-safe-refresh';
import {LifecycleTabs,LifecycleTable} from './document-controls';
import {useEffect,useRef,useState,type FormEvent} from 'react';
type View='ready'|'archived'|'recycled';
type Row={id:string;name:string;status:View;folder_id:string;subfolder_name:string|null;size_bytes:number;revision:string};
type Data={policyRevision:number;folders:{id:string;name:string;archive:boolean;restore:boolean}[];rows:Row[];truncated:boolean};
async function request(body:Record<string,unknown>,signal:AbortSignal){const r=await fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});if(r.status===401){window.location.replace('/admin?sessionExpired=1');throw Error('Session expired.');}const v=await r.json();if(r.status===403)window.dispatchEvent(new Event('ems:denied'));if(!r.ok)throw Error(v.error??'Request unavailable.');return v;}
export default function DelegatedLifecyclePanel({onChanged}:{onChanged:()=>void}){
 const [view,setView]=useState<View>('ready'),[query,setQuery]=useState(''),[search,setSearch]=useState(''),[data,setData]=useState<Data|null>(null),[busy,setBusy]=useState(false),[working,setWorking]=useState(false),[notice,setNotice]=useState('');
 const latest=useRef<Data|null>(null),list=useRef<AbortController|null>(null),mutation=useRef<AbortController|null>(null),reload=useRef<()=>void>(()=>{});
 useResumeRead(()=>reload.current(),!working,'documents');
 useEffect(()=>{let alive=true;function clear(){list.current?.abort();latest.current=null;setData(null);setBusy(false);}async function load(silent=false){if(!alive||document.visibilityState!=='visible'||mutation.current)return;list.current?.abort();const ac=new AbortController();list.current=ac;if(!silent)setBusy(true);try{const v:Data=await request({action:'drive-delegated-lifecycle-list',view,query:search},ac.signal);if(!alive||ac.signal.aborted)return;if(!Array.isArray(v.rows)||!Array.isArray(v.folders)||!Number.isInteger(v.policyRevision))throw Error('Unexpected response.');latest.current=v;setData(v);}catch(e){if(!silent&&alive&&!ac.signal.aborted){latest.current=null;setData(null);setNotice((e as Error).message);}}finally{if(alive&&!ac.signal.aborted)setBusy(false);}}reload.current=()=>void load(true);void load();return()=>{alive=false;list.current?.abort();mutation.current?.abort();latest.current=null;};},[view,search]);
 function select(next:View){if(mutation.current||next===view)return;latest.current=null;setData(null);setNotice('');setView(next);}
 function find(e:FormEvent){e.preventDefault();if(mutation.current)return;latest.current=null;setData(null);setNotice('');if(search===query.trim())reload.current();else setSearch(query.trim());}
 async function change(row:Row,operation:'archive'|'recycle'|'restore'){
  if(mutation.current||!latest.current?.rows.some(x=>x.id===row.id&&x.revision===row.revision))return;
  const snapshot=latest.current;if(!window.confirm(`${operation==='restore'?'Restore':operation==='archive'?'Archive':'Recycle'} ${row.name}? ${operation==='restore'?'This returns it to the active file list.':'This hides it from active files; the original Drive file is retained.'}`))return;
  const ac=new AbortController();mutation.current=ac;list.current?.abort();setWorking(true);setBusy(false);setNotice('');try{await request({action:'drive-delegated-lifecycle-change',id:row.id,revision:row.revision,policyRevision:snapshot.policyRevision,operation,confirmed:true},ac.signal);if(!ac.signal.aborted){setNotice('Change saved.');onChanged();}}catch(e){if(!ac.signal.aborted)setNotice((e as Error).message);}finally{if(mutation.current===ac){mutation.current=null;if(!ac.signal.aborted){latest.current=null;setData(null);setWorking(false);reload.current();}}}
 }
 return <article className="wk-panel"><LifecycleTabs view={view} select={select} busy={working}/><form className="wdoc-toolbar" onSubmit={find}><input value={query} onChange={e=>setQuery(e.target.value)} maxLength={120} aria-label="Search lifecycle files" placeholder="Search files"/><button className="wa-secondary" disabled={working}>Search</button></form>
 {notice&&<p role="status">{notice}</p>}{busy&&<p>Checking permissions…</p>}{data&&<>{data.truncated&&<p>First 200 results; refine your search.</p>}
 <LifecycleTable rows={data.rows} location={r=>data.folders.find(f=>f.id===r.folder_id)?.name??'—'} actions={row=>(view==='ready'?['archive','recycle'] as const:['restore'] as const).map(op=><button key={op} className="wa-secondary" disabled={working||busy} onClick={()=>void change(row,op)}>{op==='restore'?'Restore':op==='archive'?'Archive':'Recycle'}</button>)}/></>}</article>;
}

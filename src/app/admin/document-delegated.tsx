'use client';
import WelmityPdfPreview from './welmity-pdf-preview';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import './document-workspace.css';
import './document-delegated.css';
import DelegatedLifecyclePanel from './document-delegated-lifecycle';
import DelegatedWritePanel from './document-delegated-write';
import DelegatedTransferPanel from './document-delegated-transfer';
import DelegatedVersionsPanel from './document-delegated-versions';
import DelegatedEmailPanel from './document-delegated-email';
import DelegatedIncomingPanel from './document-delegated-incoming';
import DelegatedSubfolderWrite from './document-delegated-subfolder-write';
import DelegatedSubfolderTransfer from './document-delegated-subfolder-transfer';
type Folder={id:string;name:string;download:boolean;count:number;bytes:string};
type Row={id:string;name:string;mime:string;size_bytes:number;folder_id:string;subfolder_name:string|null;updated_at:string;starred_at:string|null;last_accessed_at:string|null;access_count:number;revision:string;download:boolean;rename:boolean};
type View='all'|'favorites'|'recent'|'frequent';
type Data={revision:number;scopeKey:string;starEnabled:boolean;emailEnabled?:boolean;incomingEnabled?:boolean;lifecycleEnabled?:boolean;writeEnabled?:boolean;subfolderWriteEnabled?:boolean;transferEnabled?:boolean;subfolderTransferEnabled?:boolean;versionEnabled?:boolean;folders:Folder[];rows:Row[];truncated:boolean};
const formatBytes=(n:number)=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KiB':(n/1048576).toFixed(1)+' MiB';
async function call(body:Record<string,unknown>,signal:AbortSignal){const r=await fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});if(r.status===401){window.location.replace('/admin?sessionExpired=1');throw Error('Session expired.');}if(!r.ok){const v=await r.json().catch(()=>({}));throw Error(v.error??'Document request unavailable.');}return r;}
export default function DelegatedDocumentWorkspace(){
 const [data,setData]=useState<Data|null>(null),[query,setQuery]=useState(''),[search,setSearch]=useState(''),[view,setView]=useState<View>('all'),[error,setError]=useState(''),[busy,setBusy]=useState(false),[working,setWorking]=useState(false),[lifecycleOpen,setLifecycleOpen]=useState(false),[preview,setPreview]=useState<{url:string;row:Row}|null>(null);
 const current=useRef<AbortController|null>(null),action=useRef<AbortController|null>(null),url=useRef<string|null>(null),lastRevision=useRef<string|null>(null),refresh=useRef<()=>void>(()=>{}),latest=useRef<Data|null>(null);
 function clearPreview(){if(url.current)URL.revokeObjectURL(url.current);url.current=null;setPreview(null);}
 useEffect(()=>{
  let alive=true;
  function clear(){current.current?.abort();action.current?.abort();action.current=null;latest.current=null;lastRevision.current=null;setData(null);setBusy(false);setWorking(false);clearPreview();}
  async function load(){if(!alive||document.visibilityState!=='visible')return;current.current?.abort();const ac=new AbortController();current.current=ac;setBusy(true);setError('');try{
   const r=await call({action:'drive-delegated-list',query:search,view},ac.signal);const v:Data=await r.json();if(!alive||ac.signal.aborted)return;
   if(!Array.isArray(v.folders)||!Array.isArray(v.rows))throw Error('Unexpected document response.');
   const scope=JSON.stringify([v.scopeKey,v.revision,v.incomingEnabled,v.emailEnabled,v.lifecycleEnabled,v.writeEnabled,v.subfolderWriteEnabled,v.transferEnabled,v.subfolderTransferEnabled,v.versionEnabled,v.folders.map(f=>[f.id,f.download])]);
   if(lastRevision.current!==null&&lastRevision.current!==scope||latest.current&&JSON.stringify(latest.current.rows.map(r=>[r.id,r.revision,r.download,r.rename]))!==JSON.stringify(v.rows.map(r=>[r.id,r.revision,r.download,r.rename]))){clearPreview();action.current?.abort();action.current=null;setLifecycleOpen(false);setWorking(false);}
   lastRevision.current=scope;latest.current=v;setData(v);
  }catch(e){if(alive&&!ac.signal.aborted){latest.current=null;setData(null);clearPreview();action.current?.abort();action.current=null;setLifecycleOpen(false);setWorking(false);setError((e as Error).message);}}finally{if(alive&&!ac.signal.aborted)setBusy(false);}}
  refresh.current=()=>void load();
  function visibility(){if(document.visibilityState==='hidden')clear();else void load();}
  function restored(e:PageTransitionEvent){if(e.persisted){clear();void load();}}
  void load();const timer=window.setInterval(()=>void load(),30000);document.addEventListener('visibilitychange',visibility);window.addEventListener('pageshow',restored);window.addEventListener('pagehide',clear);window.addEventListener('focus',refresh.current);
  const focus=refresh.current;
  return()=>{alive=false;current.current?.abort();action.current?.abort();latest.current=null;if(url.current)URL.revokeObjectURL(url.current);url.current=null;window.clearInterval(timer);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pageshow',restored);window.removeEventListener('pagehide',clear);window.removeEventListener('focus',focus);};
 },[search,view]);
 async function perform(row:Row,kind:'star'|'download'|'preview'){
  if(action.current||working||!latest.current?.rows.some(x=>x.id===row.id&&x.revision===row.revision)||kind!=='star'&&!row.download)return;
  const ac=new AbortController();action.current=ac;setWorking(true);setError('');clearPreview();
  try{const r=await call(kind==='star'?{action:'drive-delegated-star',id:row.id,revision:row.revision,starred:!row.starred_at}:{action:'drive-delegated-download',id:row.id,revision:row.revision},ac.signal);
   if(kind==='star'){await r.json();if(!ac.signal.aborted)refresh.current();return;}
   const b=await r.blob();if(ac.signal.aborted||document.visibilityState!=='visible')return;if(b.size!==row.size_bytes||!['application/pdf','image/png','image/jpeg'].includes(row.mime))throw Error('Unexpected verified file response.');
   const object=URL.createObjectURL(new Blob([b],{type:row.mime}));if(kind==='preview'){url.current=object;setPreview({url:object,row});}else{const a=document.createElement('a');a.href=object;a.download=row.name;document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(object),1000);refresh.current();}
  }catch(e){if(!ac.signal.aborted){setError((e as Error).message);latest.current=null;setData(null);clearPreview();}}finally{if(action.current===ac){action.current=null;setWorking(false);}}
 }
 function submit(e:FormEvent){e.preventDefault();clearPreview();latest.current=null;setData(null);if(search===query.trim())refresh.current();else setSearch(query.trim());}
 function changeView(next:View){if(next===view)return;clearPreview();latest.current=null;setData(null);setView(next);}
 const panelKey=JSON.stringify([data?.scopeKey,data?.revision,data?.folders.map(f=>[f.id,f.download]),data?.rows.map(r=>[r.id,r.revision,r.download,r.rename])]);
 return <section className="wc-home wk-overview wdoc wdelegated"><div className="wc-page-heading"><div><span className="wc-kicker">WELMITY · DOCUMENT STORAGE</span><h1>Document Management</h1><p>Authorized non-confidential documents</p></div><button type="button" className="wa-secondary" disabled={busy||working} onClick={()=>{clearPreview();refresh.current();}}>Refresh</button></div><p className="wdelegated-note">Only verified current files from assigned departments are visible. Archive and recovery are available only when separately enabled and assigned. Upload and rename require separate authorization. Move and copy require separate authorization and are restricted to department roots. Historical versions require a separate authorization switch. Sending a document requires a separate email permission and an assigned primary mailbox. Incoming attachment access requires a separate individually assigned primary mailbox. Full inbox and storage administration remain owner-only.</p>
 {error&&<p role="alert" className="wa-error">{error}</p>}{!data&&busy&&<p role="status">Checking access…</p>}{data&&<><div className="wk-kpis"><article className="wk-kpi"><span>Authorized departments</span><strong>{data.folders.length}</strong></article><article className="wk-kpi"><span>Verified files</span><strong>{data.folders.reduce((n,f)=>n+f.count,0)}</strong></article><article className="wk-kpi"><span>Authorized storage</span><strong>{formatBytes(data.folders.reduce((n,f)=>n+Number(f.bytes),0))}</strong></article></div><article className="wk-panel"><h2>Assigned departments</h2><div className="wdelegated-depts">{data.folders.map(f=><div key={f.id}><strong>{f.name}</strong><span>{f.count} files · {f.download?'View and download':'View metadata only'}</span></div>)}</div></article><article className="wk-panel"><div className="wdelegated-tools"><div className="wdelegated-tabs">{(['all','favorites','recent','frequent'] as const).map(v=><button key={v} type="button" disabled={working} aria-pressed={v===view} className={v===view?'wa-primary':'wa-secondary'} onClick={()=>changeView(v)}>{v==='all'?'All files':v==='favorites'?'Favourites':v==='recent'?'Recent':'Frequent'}</button>)}</div><form onSubmit={submit}><input aria-label="Search authorized documents" value={query} maxLength={120} onChange={e=>setQuery(e.target.value)} placeholder="Search file or subfolder"/><button className="wa-secondary" disabled={working}>Search</button></form></div>{data.truncated&&<p>Showing the first 200 matches. Refine your search for more specific results.</p>}<div className="wa-table-scroll"><table><thead><tr><th>File</th><th>Department / folder</th><th>Size</th><th>Actions</th></tr></thead><tbody>{data.rows.map(row=><tr key={row.id}><td><strong>{row.name}</strong></td><td>{data.folders.find(f=>f.id===row.folder_id)?.name}{row.subfolder_name?' / '+row.subfolder_name:''}</td><td>{formatBytes(row.size_bytes)}</td><td><div className="wdelegated-actions"><button type="button" aria-label={row.starred_at?'Remove favourite':'Add favourite'} disabled={working||!data.starEnabled} onClick={()=>void perform(row,'star')}>{row.starred_at?'★':'☆'}</button>{row.download&&<><button type="button" disabled={working} onClick={()=>void perform(row,'preview')}>Preview</button><button type="button" disabled={working} onClick={()=>void perform(row,'download')}>Download</button></>}</div></td></tr>)}</tbody></table></div>{!data.rows.length&&<p>No matching authorized files.</p>}</article></>}
 {data?.incomingEnabled&&<DelegatedIncomingPanel key={panelKey} revision={data.revision} onChanged={()=>{clearPreview();refresh.current();}}/>}
 {data?.emailEnabled&&<DelegatedEmailPanel key={panelKey} revision={data.revision} rows={data.rows}/>}
 {data?.versionEnabled&&<DelegatedVersionsPanel key={panelKey} revision={data.revision} rows={data.rows} onChanged={()=>{clearPreview();refresh.current();}}/>}
 {data?.subfolderTransferEnabled&&<DelegatedSubfolderTransfer key={panelKey} revision={data.revision} onChanged={()=>{clearPreview();refresh.current();}}/>}
 {data?.transferEnabled&&<DelegatedTransferPanel key={panelKey} revision={data.revision} rows={data.rows} onChanged={()=>{clearPreview();refresh.current();}}/>}
 {data?.subfolderWriteEnabled&&<DelegatedSubfolderWrite key={panelKey} revision={data.revision} onChanged={()=>{clearPreview();refresh.current();}}/>}
 {data?.writeEnabled&&<DelegatedWritePanel key={panelKey} revision={data.revision} rows={data.rows} onChanged={()=>{clearPreview();refresh.current();}}/>}
 {data?.lifecycleEnabled&&<div><button type="button" className="wa-secondary" onClick={()=>setLifecycleOpen(v=>!v)}>{lifecycleOpen?'Close archive & recovery':'Open archive & recovery'}</button>{lifecycleOpen&&<DelegatedLifecyclePanel key={panelKey} onChanged={()=>{clearPreview();refresh.current();}}/>}</div>}
 {preview&&<div className="wdelegated-preview" role="dialog" aria-label={'Preview '+preview.row.name} aria-modal="true"><div><header><strong>{preview.row.name}</strong><button type="button" className="wa-secondary" onClick={clearPreview}>Close preview</button></header>{preview.row.mime==='application/pdf'?<WelmityPdfPreview src={preview.url} name={preview.row.name}/>:<img src={preview.url} alt={preview.row.name}/>}<p>If preview is unavailable, close it and use Download.</p></div></div>}</section>;
}

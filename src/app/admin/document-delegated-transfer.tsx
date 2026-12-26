'use client';
import {Destination,Transfer} from './document-controls';
import {useEffect,useRef,useState,type FormEvent} from 'react';
type Folder={id:string;name:string;move:boolean;copy:boolean;upload:boolean};
type Row={id:string;name:string;folder_id:string;subfolder_name:string|null;revision:string};
type Scope={revision:number;folders:Folder[]};
async function call(body:Record<string,unknown>,signal:AbortSignal){const r=await fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});if(r.status===401){window.location.replace('/admin?sessionExpired=1');throw Error('Session expired.');}const v=await r.json().catch(()=>({}));if(!r.ok)throw Error(v.error??'Transfer unavailable.');return v;}
export default function DelegatedTransferPanel({revision,rows,onChanged}:{revision:number;rows:Row[];onChanged:()=>void}){
 const [scope,setScope]=useState<Scope|null>(null),[operation,setOperation]=useState<'move'|'copy'>('copy'),[selected,setSelected]=useState(''),[target,setTarget]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');const active=useRef<AbortController|null>(null);
 useEffect(()=>{const ac=new AbortController();setScope(null);setSelected('');setTarget('');setNotice('');setBusy(false);active.current?.abort();active.current=null;
  async function load(){try{const v:Scope=await call({action:'drive-delegated-transfer-scope'},ac.signal);if(!ac.signal.aborted&&document.visibilityState==='visible'&&v.revision===revision&&Array.isArray(v.folders))setScope(v);}catch{if(!ac.signal.aborted)setScope(null);}}
  function visibility(){if(document.visibilityState==='hidden'){setScope(null);setSelected('');setTarget('');active.current?.abort();active.current=null;setBusy(false);}else void load();}void load();const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void load();},30000);document.addEventListener('visibilitychange',visibility);return()=>{ac.abort();active.current?.abort();active.current=null;window.clearInterval(timer);document.removeEventListener('visibilitychange',visibility);};
 },[revision]);
 const eligible=rows.filter(row=>row.subfolder_name===null&&scope?.folders.some(f=>f.id===row.folder_id&&f[operation]));const row=eligible.find(r=>r.id===selected);const targets=scope?.folders.filter(f=>f[operation]&&f.upload&&(operation==='copy'||f.id!==row?.folder_id))??[];
 async function perform(e:FormEvent){e.preventDefault();if(active.current||busy||!row||!scope||scope.revision!==revision||!targets.some(f=>f.id===target)||document.visibilityState!=='visible')return;
  if(!window.confirm(`${operation==='move'?'Move':'Copy'} ${row.name} to ${targets.find(f=>f.id===target)?.name}?`))return;
  const ac=new AbortController();active.current=ac;setBusy(true);setNotice('');try{const v=await call({action:'drive-delegated-'+operation,confirmed:true,id:row.id,revision:row.revision,policyRevision:revision,targetFolder:target,...(operation==='copy'?{operationId:crypto.randomUUID()}: {})},ac.signal);if(ac.signal.aborted)return;setNotice(v.status==='ready'?'Transfer verified.':'Transfer outcome uncertain. Ask the owner to review; do not retry.');setSelected('');setTarget('');onChanged();}catch(e){if(!ac.signal.aborted){setNotice((e as Error).message+' If a provider operation may have started, ask the owner to review before retrying.');onChanged();}}finally{if(active.current===ac){active.current=null;setBusy(false);}}
 }
 if(!scope?.folders.length)return null;
 return <article className="wk-panel"><h2>Department transfers</h2>{notice&&<p role="status">{notice}</p>}
 <Transfer kind={operation} switchTo={v=>{setOperation(v);setSelected('');setTarget('')}} busy={busy} submit={perform} valid={!!row&&targets.some(f=>f.id===target)} folders={targets} folder={target} choose={setTarget}
 source={<Destination title="Source document" options={eligible} value={selected} choose={id=>{setSelected(id);setTarget('')}}/>}/></article>;
}

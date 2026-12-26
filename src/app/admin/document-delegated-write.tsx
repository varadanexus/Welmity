'use client';
import {Destination,FileUpload,Rename} from './document-controls';
import {useEffect,useRef,useState,type FormEvent} from 'react';
type Folder={id:string;name:string;upload:boolean;rename:boolean};
type Row={id:string;name:string;folder_id:string;revision:string;rename:boolean};
type Scope={revision:number;folders:Folder[]};
async function call(body:Record<string,unknown>,signal:AbortSignal,upload=false){const r=await fetch('/api/welmity-admin'+(upload?'?document-delegated-upload=1':''),{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});if(r.status===401){window.location.replace('/admin?sessionExpired=1');throw Error('Session expired.');}const v=await r.json().catch(()=>({}));if(!r.ok)throw Error(v.error??'Document request unavailable.');return v;}
export default function DelegatedWritePanel({revision,rows,onChanged}:{revision:number;rows:Row[];onChanged:()=>void}){
 const [scope,setScope]=useState<Scope|null>(null),[folder,setFolder]=useState(''),[selected,setSelected]=useState(''),[stem,setStem]=useState(''),[attested,setAttested]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');const input=useRef<HTMLInputElement>(null),active=useRef<AbortController|null>(null);
 useEffect(()=>{let alive=true;const ac=new AbortController();setScope(null);setFolder('');setSelected('');setStem('');setAttested(false);setBusy(false);setNotice('');if(input.current)input.current.value='';active.current?.abort();active.current=null;
  const load=async()=>{try{const s:Scope=await call({action:'drive-delegated-write-scope'},ac.signal);if(alive&&!ac.signal.aborted&&document.visibilityState==='visible'&&s.revision===revision&&Array.isArray(s.folders))setScope(s);}catch{if(alive)setScope(null);}};
  function visibility(){if(document.visibilityState==='hidden'){active.current?.abort();active.current=null;setBusy(false);setScope(null);setSelected('');setStem('');setAttested(false);if(input.current)input.current.value='';}else void load();}void load();document.addEventListener('visibilitychange',visibility);return()=>{alive=false;ac.abort();active.current?.abort();active.current=null;document.removeEventListener('visibilitychange',visibility);};
 },[revision]);
 const uploads=scope?.folders.filter(f=>f.upload)??[],renames=rows.filter(r=>r.rename===true&&scope?.folders.some(f=>f.id===r.folder_id&&f.rename));const row=renames.find(r=>r.id===selected);
 async function perform(e:FormEvent,kind:'upload'|'rename'){e.preventDefault();if(active.current||busy||!scope||scope.revision!==revision||document.visibilityState!=='visible')return;const file=input.current?.files?.[0];if(kind==='upload'&&(!file||!attested||!uploads.some(f=>f.id===folder)))return;if(kind==='rename'&&(!row||!stem.trim()))return;
  if(!window.confirm(kind==='upload'?'Upload this non-confidential file to the selected department?':'Rename '+row?.name+'?'))return;
  const ac=new AbortController();active.current=ac;setBusy(true);setNotice('');try{let body:Record<string,unknown>;if(kind==='upload'&&file){if(!file.size||file.size>2097152||!['application/pdf','image/png','image/jpeg'].includes(file.type))throw Error('Select PDF, PNG or JPEG up to 2 MiB.');const bytes=new Uint8Array(await file.arrayBuffer());let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));body={confirmed:true,nonConfidential:true,folderId:folder,name:file.name,mime:file.type,data:btoa(raw),policyRevision:revision};}else if(row){body={action:'drive-delegated-rename',confirmed:true,id:row.id,revision:row.revision,policyRevision:revision,stem};}else return;
   if(ac.signal.aborted)return;const v=await call(body,ac.signal,kind==='upload');if(ac.signal.aborted)return;setNotice(v.status==='uncertain'?'Upload outcome uncertain. Ask the owner to review; do not retry.':kind==='upload'?'Upload verified.':'Rename verified.');if(input.current)input.current.value='';setAttested(false);setSelected('');setStem('');onChanged();
  }catch(e){if(!ac.signal.aborted){setNotice((e as Error).message+' If a provider write may have started, ask the owner to review before retrying.');onChanged();}}finally{if(active.current===ac){active.current=null;setBusy(false);}}
 }
 if(!scope||!scope.folders.length)return null;
 return <article className="wk-panel"><h2>Non-confidential document storage</h2>{notice&&<p role="status">{notice}</p>}
 {uploads.length>0&&<FileUpload input={input} busy={busy} attest={attested} check={setAttested} blocked={!folder} submit={e=>void perform(e,'upload')}><Destination options={uploads} value={folder} choose={v=>{setFolder(v);setAttested(false)}}/></FileUpload>}
 {renames.length>0&&<fieldset disabled={busy}><Destination title="Rename document" options={renames} value={selected} choose={id=>{setSelected(id);setStem(renames.find(r=>r.id===id)?.name.replace(/\.(pdf|png|jpe?g)$/i,'')??'')}}/>
 {row&&<Rename name={row.name} value={stem} change={setStem} busy={busy} submit={e=>void perform(e,'rename')} cancel={()=>setSelected('')}/>}</fieldset>}</article>;
}

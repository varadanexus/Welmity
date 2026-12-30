'use client';
import {useRef,useState} from 'react';
import {changed} from './use-safe-refresh';
import './provider-removal.css';

type Review={providers:{slug:string;name:string;number:string|null}[];counts:Record<string,number>;blockers:string[];files:number;phrase:string;revision:string};
type Props={page:'doctors'|'hospitals';keys:string[];request:(path:string,body:Record<string,unknown>)=>Promise<unknown>;complete:()=>void};
export default function ProviderRemoval({page,keys,request,complete}:Props){
 const dialog=useRef<HTMLDialogElement>(null);
 const [review,setReview]=useState<Review>(),[reason,setReason]=useState(''),[phrase,setPhrase]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
 const call=(op:string,extra={})=>request('',{action:'provider-removal',page,op,...extra});
 async function inspect(){
  setBusy(true);setError('');setReview(undefined);setReason('');setPhrase('');setStatus('');
  dialog.current?.showModal();
  try{setReview(await call('inspect',{keys}) as Review)}
  catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 async function clean(){
  setBusy(true);
  try{
   for(let i=0;i<25;i++){
    setStatus('Checking approved media cleanup…');
    if(!(await call('cleanup') as {processed:boolean}).processed){setStatus('Media cleanup complete.');return}
   }
   setStatus('25 files processed. Resume cleanup to check for more.');
  }catch{setStatus('Media cleanup pending. Check Drive access and file locations, then resume.')}
  finally{setBusy(false)}
 }
 async function remove(){
  if(!review||busy)return;
  setBusy(true);setError('');
  try{
   const result=await call('delete',{keys:review.providers.map(p=>p.slug),reason:reason.trim(),confirmation:phrase,revision:review.revision}) as {files:number};
   dialog.current?.close();setReview(undefined);complete();changed(page);
   if(page==='doctors')changed('doctor-affiliations');
   if(result.files)await clean();
  }catch(e){setError((e as Error).message);setReview(undefined)}
  finally{setBusy(false)}
 }
 return <>
  {keys.length>0&&<button type="button" className="wr-danger" disabled={busy||keys.length>25} onClick={inspect}>{keys.length>25?'Select up to 25':'Delete selected ('+keys.length+')'}</button>}
  {page==='hospitals'&&<button type="button" disabled={busy} onClick={clean}>Resume media cleanup</button>}
  {status&&<span role="status">{status}</span>}
  <dialog className="wr-review" ref={dialog} aria-labelledby="wr-title" onCancel={e=>{if(busy)e.preventDefault()}}>
   <div className="wr-content">
    <small>WELMITY · ADMINISTRATOR REVIEW</small>
    <h2 id="wr-title">Permanently delete {page==='doctors'?'doctor':'hospital'} records?</h2>
    {busy&&<p role="status">{review?'Deleting records…':'Checking dependencies…'}</p>}
    {error&&<p role="alert">{error}</p>}
    {review&&<>
     <ul>{review.providers.map(p=><li key={p.slug}><strong>{p.name}</strong> · {p.number?'WLM-HSP-'+p.number.padStart(6,'0'):p.slug}</li>)}</ul>
     <h3>Records to remove</h3>
     <div className="wr-counts">{Object.entries(review.counts).map(([key,n])=><span key={key}>{key.replaceAll('_',' ')} <b>{n}</b></span>)}</div>
     <p>This cannot be undone. Audit history remains private and identifiers stay reserved. Portal accounts are preserved.</p>
     {page==='hospitals'&&<p>{review.files} current media files will move to Drive trash. Archived files and general documents are retained.</p>}
     {review.blockers.length?review.blockers.map(x=><p key={x} role="alert">{x}</p>):<>
      <label>Reason for deletion<textarea required minLength={8} maxLength={500} placeholder="Explain why these records must be removed" value={reason} onChange={e=>setReason(e.target.value)}/></label>
      <label>Type {review.phrase} to confirm<input autoComplete="off" value={phrase} onChange={e=>setPhrase(e.target.value)}/></label>
     </>}
    </>}
   </div>
   <footer><button type="button" disabled={busy} onClick={()=>dialog.current?.close()}>Cancel</button>
    {review&&!review.blockers.length&&<button type="button" className="wr-danger" disabled={busy||reason.trim().length<8||phrase!==review.phrase} onClick={remove}>Delete permanently</button>}
   </footer>
  </dialog>
 </>
}

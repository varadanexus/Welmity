'use client';
import {useContext,useState} from 'react';
import type {Call,Result} from './doctor-desk';
import {RegisterAuthority,useRegisterActions} from './register-authority';
import RecordModal from './record-modal';

export default function DoctorAdministration({call}:{call:Call}){
 const actor=useContext(RegisterAuthority),can=useRegisterActions('doctors');
 const [open,show]=useState(false),[busy,wait]=useState(false),[access,set]=useState<Result>(),[error,warn]=useState('');
 const owner=actor?.is_owner&&can('assign')&&can('edit');
 async function run(op:string){
  if(!owner||busy)return;
  if(op!=='connect-status'&&!window.confirm(op==='connect-grant'?'Allow this activated TEST account to view WLM-DR-000001 for up to 24 hours?':'Revoke Doctor Connect TEST access now?'))return;
  show(true);wait(true);warn('');
  try{set(await call({op,version:access?.version,confirmed:op!=='connect-status'}))}
  catch(e){set(undefined);warn((e as Error).message)}finally{wait(false)}
 }
 return <details><summary>Doctor Connect administration</summary>
  <div className="dr-panels"><article><h3>Portal User Management</h3>
   <p>Account access and lifecycle · Genuine provisioning is not yet available.</p>
   {owner?<button className="wa-secondary" onClick={()=>void run('connect-status')}>Manage TEST access</button>:<p>TEST access requires the protected Owner.</p>}</article>
   {can('history')&&<article><h3>Applications & Requests</h3>Unavailable until doctor onboarding and request review are released.</article>}
   {can('assign')&&<article><h3>Communications</h3>Unavailable until secure delivery and consent controls are released.</article>}
  </div>
  {owner&&open&&<RecordModal title="Doctor Connect · TEST access" eyebrow="WLM-DR-000001 · Read only" close={()=>{show(false);set(undefined)}} busy={busy} write={false} saveLabel="" error={error}>
   <p>This does not confirm an affiliation or send an invitation. Only the named synthetic account can use this grant.</p>
   {busy?<p role="status">Checking access…</p>:<>
    {access&&<><p>{access.login||'No eligible activated TEST membership'}</p>
     <p>{access.active?'Enabled until '+new Date(access.expires).toLocaleString():'Disabled'}</p>
     {access.login&&!access.active&&<button className="wa-primary" onClick={()=>void run('connect-grant')}>Grant TEST access · up to 24 hours</button>}
     {access.revocable&&<button className="wa-secondary" onClick={()=>void run('connect-revoke')}>Revoke TEST access</button>}</>}
    <button className="wa-secondary" onClick={()=>void run('connect-status')}>Refresh</button>
    {access?.active&&<p>Use the existing TEST sign-in at /portals/doctor in a separate browser.</p>}
   </>}
  </RecordModal>}
 </details>;
}
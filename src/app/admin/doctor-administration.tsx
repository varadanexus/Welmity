'use client';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {Fields,IdentityMark} from '@/components/portal/register';
import {doctorPortalPages,moduleHref} from './command-navigation';
import {useResumeRead} from './use-safe-refresh';
import RecordModal from './record-modal';
import './partner-desk.css';

type Request=(path:string,body:Record<string,unknown>,signal?:AbortSignal)=>Promise<unknown>;
type Access={active:boolean;expires:string|null;eligible?:boolean;login?:string|null;version?:number;revocable?:boolean};
type Decision='grant'|'revoke';
const format=(date:string)=>new Date(date).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'long'});

export default function DoctorAdministration({page,request,denied}:{page:string;request:Request;denied:()=>void}){
 const live=page==='doctor-connect'||page==='doctor-users';
 return <div className="pd">
  <header><small>DOCTOR MANAGEMENT / PORTAL &amp; COMMUNICATIONS</small><h1>{doctorPortalPages[page]}</h1>
   <nav aria-label="Doctor Connect administration">{Object.entries(doctorPortalPages).map(([id,name])=>
    <Link key={id} prefetch={false} aria-current={id===page?'page':undefined} href={moduleHref(id)}>{name}</Link>)}</nav>
  </header>
  {live?<AccessPanel page={page} request={request} denied={denied}/>:<section>
   <small className="pd-kicker">NOT YET AVAILABLE</small>
   {page==='doctor-requests'?<><h2>Doctor applications and requests</h2><p>Application review requires free onboarding, identity matching and a dedicated review process. This page does not accept submissions.</p></>:
    <><h2>Doctor communications</h2><p>Messaging and invitations require consent, verified recipients and secure delivery controls. Sending is not enabled.</p></>}
  </section>}
 </div>;
}

function AccessPanel({page,request,denied}:{page:string;request:Request;denied:()=>void}){
 const home=page==='doctor-connect';
 const [access,set]=useState<Access>(),[open,show]=useState(false),[decision,choose]=useState<Decision>();
 const [busy,wait]=useState(false),[error,warn]=useState(''),[notice,say]=useState('');
 const flight=useRef<AbortController|null>(null);
 async function run(change?:Decision){
  if(flight.current||change&&(home||!access))return;
  const ac=new AbortController();flight.current=ac;
  wait(true);warn('');say('');
  try{
   const result=await request('',{action:'doctor-portal-admin',page,op:'connect-'+(change||'status'),
    ...(change?{confirmed:true,version:access?.version}:{})},ac.signal) as Access;
   if(ac.signal.aborted)return;
   set(result);choose(undefined);
   if(change)say(change==='revoke'?'TEST access revoked.':result.active?'TEST access granted.':'Access is not active. Check the membership.');
  }catch(e){
   if(ac.signal.aborted)return;
   set(undefined);choose(undefined);warn((e as Error).message);
   if([401,403].includes((e as {status:number}).status)){show(false);denied()}
  }finally{if(flight.current===ac){flight.current=null;wait(false)}}
 }
 useEffect(()=>{
  const timer=setTimeout(()=>void run(),0);
  return()=>{clearTimeout(timer);flight.current?.abort();flight.current=null};
 },[page]);
 useResumeRead(()=>run(),!open,'doctor-portal-admin');
 useEffect(()=>{
  if(!access?.active||!access.expires)return;
  const timer=setTimeout(()=>set(old=>old===access?{...old,active:false}:old),Math.max(0,Date.parse(access.expires)-Date.now()));
  return()=>clearTimeout(timer);
 },[access]);
 const eligible=home?access?.eligible:!!access?.login;
 const status=access?.active?'Active':access?.revocable&&access.expires&&Date.parse(access.expires)<=Date.now()?'Expired':'Inactive';
 const expiry=access?.active&&access.expires?format(access.expires):'No active grant';
 const fields=<Fields items={{'Doctor ID':'WLM-DR-000001','External TEST login':access?.login||'No eligible activated membership','Doctor Connect access':status,'Valid until':expiry}}/>;
 const refresh=<button disabled={busy} onClick={()=>void run()}>{busy?'Checking access…':'Refresh status'}</button>;
 return <>
  <div className="pd-tools">{refresh}{!open&&error&&<p role="alert">{error}</p>}{!open&&notice&&<p role="status">{notice}</p>}</div>
  {home?<>
   <div className="pd-grid">
    <article>Doctor Connect<strong>Read only</strong>Portal shell available for authorized TEST access</article>
    <article>Genuine accounts<strong>Not open</strong>Provisioning and lifecycle management are deferred</article>
    <article>TEST access<strong>{access?status:error?'Unavailable':'Checking…'}</strong>{access&&(access.active?expiry:eligible?'Eligible external login':'No eligible activated login')}</article>
    <article>Registration<strong>Not open</strong>Free onboarding is not yet available</article>
   </div>
   <section><small className="pd-kicker">AVAILABLE IN DOCTOR CONNECT</small><h2>Professional workspace</h2>
    <p>View the executive dashboard, permanent doctor identity, hospital affiliations and current session. Hospital selection filters affiliations without changing the doctor’s identity.</p>
    <Link href={moduleHref('doctor-users')} prefetch={false}>Manage portal access →</Link> · <a href="/portals/doctor" target="_blank" rel="noopener noreferrer">Open external portal ↗</a>
   </section></>:<>
   {access&&<section><div className="pd-tools"><IdentityMark name="TEST Doctor"/><div><small className="pd-test">SYNTHETIC ACCOUNT · OWNER ONLY</small><h2>Doctor Connect TEST access</h2></div></div>
    {fields}<button className="pd-go" disabled={busy} onClick={()=>{say('');show(true)}}>Manage TEST access</button></section>}
   <section><h2>Genuine doctor accounts</h2><p>Account creation, invitations and lifecycle changes are not yet available.</p></section>
  </>}
  {open&&<RecordModal title="Manage TEST access" eyebrow="Doctor Connect · Protected Owner" busy={busy} write={false} saveLabel="" error={error} close={()=>{show(false);choose(undefined)}}>
   {access&&<>{fields}<p>Read-only access ends after 24 hours or at membership expiry, whichever comes first. No invitation is sent and no affiliation is confirmed.</p>
    {notice&&<p role="status">{notice}</p>}
    {decision?<><p>{decision==='grant'?'Allow this external TEST login to view the synthetic doctor?':'Revoke this login’s Doctor Connect access now?'}</p>
     <button disabled={busy} className="pd-go" onClick={()=>void run(decision)}>{decision==='grant'?'Confirm grant':'Confirm revocation'}</button>
     <button disabled={busy} onClick={()=>choose(undefined)}>Cancel</button></>:<>
     {access.login&&!access.active&&<button disabled={busy} className="pd-go" onClick={()=>choose('grant')}>Grant TEST access</button>}
     {access.revocable&&<button disabled={busy} onClick={()=>choose('revoke')}>Revoke TEST access</button>}
     {access.active&&<p>Use this existing TEST login at /portals/doctor in a separate browser.</p>}
    </>}
   </>}{!decision&&refresh}
  </RecordModal>}
 </>;
}
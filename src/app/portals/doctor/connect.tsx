'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import dynamic from 'next/dynamic';
import Shell from './shell';
import {Card} from '@/components/portal/ui';
import {portalLocation,setPortalLocation} from '@/components/portal/location';
import {destination,type DoctorSession,type PageId} from '@/lib/doctor-portal';
import './doctor.css';

const loading=()=><p role="status">Loading workspace…</p>;
const Overview=dynamic(()=>import('./overview'),{loading});
const Directory=dynamic(()=>import('./directory'),{loading});
const Account=dynamic(()=>import('./account'),{loading});
const Clinical=dynamic(()=>import('./clinical'),{loading});
const login='/login?portal=doctor';
function hint(){
 const {id,membership}=portalLocation();
 const page=destination(id).id;
 return new URLSearchParams({page,...(membership?{workspace:membership}:{})}).toString();
}
export default function Connect(){
 const [data,set]=useState<DoctorSession>(),[error,warn]=useState(''),[denied,deny]=useState(false);
 const flight=useRef<{key:string;controller:AbortController}|null>(null);
 const signingOut=useRef(false);
 const read=useCallback(async()=>{
  if(signingOut.current)return;
  const key=hint();if(flight.current?.key===key)return;
  flight.current?.controller.abort();
  const controller=new AbortController(),{signal}=controller;flight.current={key,controller};
  warn('');deny(false);
  try{
   const r=await fetch('/api/doctor-connect?'+key,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',cache:'no-store',signal});
   if(signal.aborted)return;
   if(r.status===401){set(undefined);location.replace(login+'#'+key);return}
   if(r.status===403){set(undefined);deny(true);return}
   if(!r.ok)throw Error();
   const next:DoctorSession=await r.json();if(signal.aborted)return;
   if(next.version!==1)throw Error();
   setPortalLocation(next.page,next.workspace,{},true);set(next);
  }catch{if(!signal.aborted){set(undefined);warn('Could not load Doctor Connect. Please try again.')}}
  finally{if(flight.current?.controller===controller)flight.current=null}
 },[]);
 useEffect(()=>{
  const restore=()=>void read(),resume=()=>{if(!document.hidden)restore()};
  const hide=()=>{flight.current?.controller.abort();flight.current=null;set(undefined)};
  const show=(e:PageTransitionEvent)=>{if(e.persisted)restore()};
  const timer=setTimeout(restore,0);
  window.addEventListener('popstate',restore);window.addEventListener('pagehide',hide);window.addEventListener('pageshow',show);
  document.addEventListener('visibilitychange',resume);
  return()=>{clearTimeout(timer);flight.current?.controller.abort();flight.current=null;
   window.removeEventListener('popstate',restore);window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',show);
   document.removeEventListener('visibilitychange',resume)};
 },[read]);
 useEffect(()=>{
  if(!data)return;
  const timer=setTimeout(()=>{set(undefined);deny(true)},Math.max(0,Date.parse(data.expires)-Date.now()));
  return()=>clearTimeout(timer);
 },[data]);
 function go(id:PageId,workspace=data?.workspace){
  if(!data?.pages.includes(id))return;
  setPortalLocation(id,workspace||undefined,{});void read();
 }
 async function logout(){
  if(signingOut.current)return;
  signingOut.current=true;
  flight.current?.controller.abort();flight.current=null;set(undefined);
  try{
   const r=await fetch('/api/external-session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'logout',binding:data?.binding}),cache:'no-store'});
   if(!r.ok)throw Error();location.replace(login);
  }catch{signingOut.current=false;warn('Sign-out could not be confirmed. Reload and try again.')}
 }
 if(!data)return <main className="dc-entry"><h1>WELMITY Doctor Connect</h1>
  {denied||error?<><p role="alert">{error||'Access is unavailable or expired. Check your account or ask WELMITY to review your access.'}</p>
   <button onClick={()=>void read()}>Retry</button> <a href={login+'#'+hint()}>Return to sign in</a></>:loading()}</main>;
 return <Shell data={data} go={go} logout={logout}>
  {data.page==='home'?<Overview data={data} go={go}/>:data.page==='notifications'?
   <Card title="Notifications unavailable"><p>Appointment alerts and report updates are not connected yet.</p></Card>:
   data.page==='settings'?<Account data={data} logout={logout}/>:
   ['appointments','patients','prescriptions'].includes(data.page)?<Clinical key={data.page} page={data.page}/>:
   <Directory data={data} go={go}/>}
 </Shell>;
}
'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import dynamic from 'next/dynamic';
import Shell from '@/components/portal/shell';
import {Badge,Card} from '@/components/portal/ui';
import {portalLocation,setPortalLocation} from '@/components/portal/location';
import {navigation,type DoctorSession} from './navigation';
import './doctor.css';

const loading=()=><p role="status">Loading workspace…</p>;
const Overview=dynamic(()=>import('./overview'),{loading});
const Directory=dynamic(()=>import('./directory'),{loading});
const Account=dynamic(()=>import('./account'),{loading});
const login='/login?portal=doctor';
function hint(){
 const {id,membership}=portalLocation();
 const page=navigation([]).flatMap(s=>s.items).some(i=>i.id===id)?id:'dashboard';
 return new URLSearchParams({page,...(membership?{workspace:membership}:{})}).toString();
}
export default function Connect(){
 const [data,set]=useState<DoctorSession>(),[error,warn]=useState(''),[denied,deny]=useState(false);
 const flight=useRef<{key:string;controller:AbortController}|null>(null);
 const read=useCallback(async()=>{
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
 function go(id:string,workspace=data?.workspace){
  if(!data?.pages.includes(id))return;
  setPortalLocation(id,workspace||undefined,{});void read();
 }
 async function logout(){
  flight.current?.controller.abort();flight.current=null;set(undefined);
  try{
   const r=await fetch('/api/external-session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'logout',binding:data?.binding}),cache:'no-store'});
   if(!r.ok)throw Error();location.replace(login);
  }catch{warn('Sign-out could not be confirmed. Reload and try again.')}
 }
 if(!data)return <main className="dc-entry"><h1>WELMITY Doctor Connect</h1>
  {denied||error?<><p role="alert">{error||'Access is unavailable or expired. Check your account or ask WELMITY to review your access.'}</p>
   <button onClick={()=>void read()}>Retry</button> <a href={login+'#'+hint()}>Return to sign in</a></>:loading()}</main>;
 const role=data.mode==='applicant'?'Doctor applicant':data.designation||'Doctor';
 return <Shell product="Doctor Connect" sections={navigation(data.pages)} active={data.page} go={go}
  user={data.name} role={(data.mode==='test'?'TEST · ':'')+role} records={()=>null}
  selector={data.scopes.length?<select aria-label="Hospital affiliation" value={data.workspace||''} onChange={e=>go('affiliations',e.target.value)}>
   <option value="">All affiliations</option>{data.scopes.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
  </select>:<span>Personal workspace</span>}
  actions={<><button onClick={()=>go('account')}>Account Settings</button><button onClick={()=>void logout()}>Sign out</button></>}
  support={<p>Choose a hospital to filter affiliations. Your professional identity stays the same. Registration is free and not yet open. For access issues, contact WELMITY without sending credentials.</p>}>
  <div className="ep-stack">
   {data.mode==='test'&&<div className="dc-banner"><Badge>TEST</Badge> Synthetic doctor · Read only · No operational or public access</div>}
   {data.page==='dashboard'?<Overview data={data} go={go}/>:data.page==='notifications'?
    <Card title="Notification centre"><p>No notification feed is connected. Delivery requires the communications release.</p></Card>:
    data.page==='account'?<Account data={data} logout={logout}/>:<Directory data={data}/>}
  </div>
 </Shell>;
}
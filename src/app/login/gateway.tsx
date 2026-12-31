'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import AccountLinks from '@/components/external-account-links';
import {portals,registration,type Workspace} from '@/lib/external-portals';

type Session={workspaces:Workspace[];binding:string};
const emailKey='welmity.external.rememberedEmail';
async function post(payload:object){
 const res=await fetch('/api/external-session',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)});
 const data=await res.json();
 if(!res.ok)throw Error(data.error||'Please retry.');
 return data;
}
export default function Gateway({register,unavailable}:{register:string;unavailable:string}){
 const [mode,setMode]=useState(register),[busy,setBusy]=useState(true),[message,note]=useState('');
 const [email,setEmail]=useState(''),[remember,save]=useState(false),[ticket,setTicket]=useState('');
 const [session,setSession]=useState<Session|null>(null);
 const initial=useRef<Promise<Session>|null>(null);
 function route(s:Session,automatic:boolean){
  if(s.workspaces.length===1&&automatic){location.replace(s.workspaces[0].href);return}
  setSession(s.workspaces.length?s:null);setBusy(false);
 }
 useEffect(()=>{
  let live=true;
  const legacy=location.hash==='#register';if(legacy){setMode('hospital');history.replaceState(null,'',registration)}
  try{const stored=localStorage.getItem(emailKey);if(stored){setEmail(stored);save(true)}}catch{}
  initial.current??=post({op:'workspaces'});
  initial.current.then(s=>{if(live)route(s,!register&&!legacy&&!unavailable)}).catch(()=>{if(live){setBusy(false);note('Could not check your session. Try signing in again.')}});
  const restore=(event:PageTransitionEvent)=>{if(event.persisted)location.reload()};
  window.addEventListener('pageshow',restore);
  return()=>{live=false;window.removeEventListener('pageshow',restore)};
 },[register,unavailable]);
 const applicant=mode==='hospital';
 function change(next:string){setMode(next);setTicket('');note('')}
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return;
  const form=new FormData(e.currentTarget);setBusy(true);note('');
  try{
   if(ticket){
    await post({op:'verify',ticket,code:form.get('externalCode')});
    setTicket('');route(await post({op:'workspaces'}),true);return;
   }
   const challenge=await post({op:'issue',email,secret:form.get('externalKey'),register:applicant?'hospital':undefined});
   try{if(remember)localStorage.setItem(emailKey,email.trim());else localStorage.removeItem(emailKey)}catch{}
   setTicket(challenge.ticket);
  }catch(err){note(err instanceof Error?err.message:'Connection interrupted. Please retry.')}
  setBusy(false);
 }
 async function logout(){
  setBusy(true);try{await post({op:'logout',binding:session?.binding});setSession(null);note('')}
  catch{note('Could not confirm sign-out. Reload and try again.')}
  finally{setBusy(false)}
 }
 return <div aria-busy={busy}><AccountLinks signedIn={!!session}/>
  {unavailable&&<p className="wl-alert">{unavailable} is not yet available.</p>}
  {message&&<p role="alert" className="wl-alert">{message}</p>}
  {busy&&<p role="status">Please wait…</p>}
  {session?<><h2>Choose a workspace</h2><p>Continue with your current account, or sign out to use another account.</p>
   {session.workspaces.map(w=><a key={w.href} className="wl-option" href={w.href}>{w.name} →</a>)}
   <button disabled={busy} onClick={logout}>Sign out</button></>:
   mode==='choose'?<><h2>Register with WELMITY</h2><p>Choose your account category.</p>
    {portals.map(p=>p.enabled?<a key={p.id} className="wl-option" href={registration}>Hospital · Free registration →</a>:<div key={p.id} className="wl-option" aria-disabled="true">{p.name}{p.id==='doctor'?' · Free':''}<small>Not yet available</small></div>)}
    <a href="/login">Back to login</a></>:
   mode==='help'?<><h2>Recover access</h2><p>Lost your individual key? Contact WELMITY to verify your authority and request a replacement. Replacing a key signs out existing sessions.</p><p>To resume an application, request a new code using the email address you used to apply.</p><a className="wl-option" href="/contact">Contact support →</a><a className="wl-option" href={registration}>Resume an application →</a><a href="/login">Back to login</a></>:
   <><h2>{ticket?'Check your email':applicant?'Hospital application':'Sign in'}</h2>
    <p>{ticket?'If your details are eligible, a six-digit code will arrive by email. It expires in 10 minutes.':applicant?'Start or resume a free application. This does not grant hospital workspace access.':'Enter your registered email address and the individual access key issued by WELMITY.'}</p>
    <form key={ticket||mode} autoComplete="off" onSubmit={submit} method="post">
     <fieldset disabled={busy}>
      {ticket?<label>Verification code<input required name="externalCode" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoFocus/></label>:<>
       <label>Registered email address<input type="email" name="externalEmail" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="off" maxLength={254} required/></label>
       {!applicant&&<label>Access key<input type="password" name="externalKey" autoComplete="new-password" data-1p-ignore="true" data-lpignore="true" maxLength={128} required/></label>}
       <label className="wl-remember"><input type="checkbox" checked={remember} onChange={e=>{save(e.target.checked);if(!e.target.checked)try{localStorage.removeItem(emailKey)}catch{}}}/>Remember email on this device</label>
      </>}
      <button className="wl-submit">{ticket?'Verify and continue':'Send verification code'} →</button>
     </fieldset>
    </form>
    {ticket?<><p>Wait 90 seconds before requesting a new code.</p><button disabled={busy} onClick={()=>change(mode)}>Start over</button></>:<>
     <button disabled={busy} onClick={()=>change('help')}>Trouble signing in?</button>
     <hr/>{applicant?<a href="/login">Sign in with an access key</a>:<a href={registration}>Track an application →</a>}
     <a className="wl-option" href="/login?register=choose">Register with WELMITY →</a>
    </>}
   </>}
 </div>;
}
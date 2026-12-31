'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import CountryPhoneInput from '@/components/country-phone-input';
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
function Password({name,label}:{name:string;label:string}){
 const [visible,toggle]=useState(false);
 return <div className="wl-field"><label htmlFor={name}>{label}</label><div className="wl-secret">
  <input id={name} name={name} required type={visible?'text':'password'} autoComplete={name==='current'?'current-password':'new-password'} maxLength={256}/>
  <button type="button" aria-label={`Show ${label.toLowerCase()}`} aria-pressed={visible} onClick={()=>toggle(!visible)}>{visible?'Hide':'Show'}</button>
 </div></div>;
}
const titles:Record<string,string>={login:'Welcome back',activate:'Activate your account',reset:'Reset your password',otp:'Sign in with OTP',applicant:'Hospital application',choose:'Register with WELMITY'};
export default function Gateway({register,unavailable}:{register:string;unavailable:string}){
 const [mode,setMode]=useState(register||'login'),[busy,wait]=useState(true),[message,note]=useState('');
 const [email,address]=useState(''),[mobile,number]=useState(''),[byPhone,phone]=useState(false),[remember,save]=useState(false);
 const [ticket,setTicket]=useState(''),[masked,mask]=useState(''),[permit,allow]=useState(''),[end,deadline]=useState(0),[seconds,tick]=useState(0);
 const [session,setSession]=useState<Session|null>(null),[reset,success]=useState(false);
 const initial=useRef<Promise<Session>|null>(null);
 function route(s:Session,automatic:boolean){
  if(s.workspaces.length===1&&automatic){location.replace(s.workspaces[0].href);return}
  setSession(s.workspaces.length?s:null);wait(false);
 }
 useEffect(()=>{
  let live=true;
  const legacy=location.hash==='#register';if(legacy){setMode('applicant');history.replaceState(null,'',registration)}
  try{localStorage.removeItem(emailKey)}catch{}
  initial.current??=post({op:'workspaces'});
  initial.current.then(s=>{if(live)route(s,!register&&!legacy&&!unavailable)}).catch(()=>{if(live){wait(false);note('Could not check your session. Try signing in again.')}});
  const restore=(e:PageTransitionEvent)=>{if(e.persisted)location.reload()};
  window.addEventListener('pageshow',restore);return()=>{live=false;window.removeEventListener('pageshow',restore)};
 },[register,unavailable]);
 useEffect(()=>{
  if(!end)return;
  const id=setInterval(()=>tick(Math.max(0,Math.ceil((end-Date.now())/1000))),1000);
  return()=>clearInterval(id);
 },[end]);
 function change(next:string){setMode(next);setTicket('');allow('');deadline(0);note('');phone(false);number('');success(false);save(false)}
 const login=mode==='login',activate=mode==='activate';
 const title=session?'Choose a workspace':permit?activate?'Create your password':'Set a new password':ticket?'Check your email':titles[mode];
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return;
  const form=new FormData(e.currentTarget);wait(true);note('');
  try{
   if(session){await post({op:'logout',binding:session.binding});setSession(null);change('login');return}
   let result;
   if(permit)result=await post({op:'finish',permit,password:form.get('password'),confirm:form.get('confirm'),mobile:activate?mobile:'',remember});
   else if(ticket)result=await post({op:'verify',ticket,code:form.get('code'),remember});
   else if(login)result=await post({op:'password',...(byPhone?{mobile}:{email}),password:form.get('current'),remember});
   else{
    const v=await post({op:'issue',email,purpose:mode,key:form.get('key'),channel:'email'});
    setTicket(v.ticket);mask(v.masked);deadline(Date.now()+v.expires*1000);tick(v.expires);return;
   }
   if(result.permit){setTicket('');allow(result.permit);deadline(Date.now()+300000);tick(300);return}
   if(result.reset){change('login');success(true);return}
   change('login');route(await post({op:'workspaces'}),true);
  }catch(err){note(err instanceof Error?err.message:'Connection interrupted. Please retry.')}
  finally{wait(false)}
 }
 const time=`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
 return <form method="post" onSubmit={submit} aria-busy={busy}>
  <AccountLinks signedIn={!!session}/>
  <div className="wl-cap"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg> WELMITY · Secure access</div>
  <h1 id="access-heading" aria-live="polite">{title}</h1>
  {unavailable&&<p>{unavailable} is not yet available.</p>}
  {reset&&<p role="status">Password updated. All sessions for this account have been signed out. Sign in again.</p>}
  {message&&<p role="alert">{message}</p>}
  <fieldset disabled={busy} key={title}>
   {session?<><p>Continue with your authorized account.</p>{session.workspaces.map(w=><a className="wl-choice" key={w.href} href={w.href}>{w.name} →</a>)}<button>Sign out</button></>:
   mode==='choose'?<>{portals.map(p=>p.enabled?<a key={p.id} className="wl-choice" href={registration}>Hospital · Free registration →</a>:<div key={p.id} className="wl-choice" aria-disabled="true">{p.name}<small>Not yet available</small></div>)}</>:
   permit?<><p>Use at least 15 characters with uppercase, lowercase, a number and a symbol. Maximum 256 UTF-8 bytes.</p>
    <Password name="password" label="New password"/><Password name="confirm" label="Confirm password"/>
    {activate&&<><CountryPhoneInput patient value={mobile} onChange={number} label="Mobile number (optional)"/><p>Mobile sign-in is available only after WELMITY independently verifies ownership. Contact support to complete this step.</p></>}
    <button className="wl-primary" disabled={!seconds}>{activate?'Activate account':'Reset password'}</button><small>{seconds?`Complete within ${time}`:'Verification expired. Start again.'}</small></>:
   ticket?<><p role="status">Request received. If eligible, you’ll receive a six-digit code at {masked}. Inbox delivery is not confirmed.</p>
    <label className="wl-field">Email verification code<input className="wl-pin" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required maxLength={6}/></label>
    <p>{seconds?`Code expires in ${time}`:'Code expired.'} Never share your code.</p>
    <button className="wl-primary" disabled={!seconds}>Verify and continue</button>
    <button type="button" disabled={seconds>510} onClick={()=>change(mode)}>{seconds>510?`Resend available in ${seconds-510}s`:'Request another code →'}</button></>:
   <>{login?<div className="wl-switch">{['Email address','Mobile number'].map((v,i)=><button type="button" key={v} aria-pressed={byPhone===!!i} onClick={()=>{phone(!!i);note('')}}>{v}</button>)}</div>:
    <p>{activate?'Use the email address and individual key from your WELMITY invitation.':mode==='applicant'?'Start, resume or track a free application. This does not grant workspace access.':mode==='reset'?'Verify your registered email to choose a new password.':'Use a one-time code instead of your password.'}</p>}
    {login&&byPhone?<CountryPhoneInput patient value={mobile} onChange={number} required label="Registered mobile number"/>:
    <label className="wl-field">{mode==='applicant'?'Application email address':'Registered email address'}<input type="email" value={email} onChange={e=>address(e.target.value)} autoComplete="username" name="email" required maxLength={254}/></label>}
    {activate&&<label className="wl-field">Individual access key<input type="password" name="key" autoComplete="off" required maxLength={128}/></label>}
    {login?<><Password name="current" label="Password"/><div className="wl-row"><label title="Keep this session after closing the browser for up to eight hours"><input type="checkbox" checked={remember} onChange={e=>save(e.target.checked)}/> Remember me</label><button type="button" onClick={()=>change('reset')}>Forgot password?</button></div></>:
    <small>Email verification · WhatsApp unavailable</small>}
    <button className="wl-primary">{login?'Sign in':'Send email code'} <span aria-hidden="true">→</span></button>
    {login&&<><div className="wl-row"><button type="button" onClick={()=>change('otp')}>Sign in with OTP</button><button type="button" onClick={()=>change('activate')}>First-time user?</button></div><div className="wl-row wl-bottom"><a href="/login?register=choose">Register</a><a href={registration}>Track application</a></div></>}
   </>}
   {mode==='reset'&&<p>Can’t access your email? <a href="/contact">Request assisted recovery</a>.</p>}
   {!session&&!login&&<div className="wl-row wl-bottom"><a href="/login">Back to sign in</a><a href="/contact">Get help</a></div>}
  </fieldset>
  {busy&&<small role="status">Please wait…</small>}
 </form>;
}

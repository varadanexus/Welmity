'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import CountryPhoneInput from '@/components/country-phone-input';
import AccountLinks from '@/components/external-account-links';
import {portals,registration,type Workspace} from '@/lib/external-portals';
import {externalPasswordChecks,validExternalPassword} from '@/lib/external-password';

type Session={workspaces:Workspace[];binding:string};
const emailKey='welmity.external.rememberedEmail';
async function post(payload:object){
 const res=await fetch('/api/external-session',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)});
 const data=await res.json();
 if(!res.ok)throw Error(data.error||'Please retry.');
 return data;
}
function Password({name,label,onValue,mismatch}:{name:string;label:string;onValue?:(value:string)=>void;mismatch?:boolean}){
 const [visible,toggle]=useState(false);
 return <div className="wl-field"><label htmlFor={name}>{label}</label><div className="wl-secret">
  <input id={name} name={name} required type={visible?'text':'password'} autoComplete={name==='current'?'current-password':'new-password'} maxLength={name==='current'?256:undefined}
   onChange={e=>onValue?.(e.currentTarget.value)} aria-invalid={mismatch} aria-describedby={name==='password'?'wl-rules':mismatch?'wl-mismatch':undefined}/>
  <button type="button" aria-label={`${visible?'Hide':'Show'} ${label.toLowerCase()}`} onClick={()=>toggle(!visible)}>{visible?'Hide':'Show'}</button>
 </div>{mismatch&&<small id="wl-mismatch" role="alert">Passwords do not match.</small>}</div>;
}
function NewPassword({action,expired}:{action:string;expired:boolean}){
 const [password,setPassword]=useState(''),[confirmation,setConfirmation]=useState('');
 const checks=externalPasswordChecks(password);
 return <>
  <Password name="password" label="New password" onValue={setPassword}/>
  <ul id="wl-rules" className="wl-rules" aria-label="Password requirements" aria-live="polite">
   {checks.map(({label,met})=><li key={label} data-met={met}><span role="img" aria-label={met?'Met':'Not met'}>{met?'✓':'○'}</span>{label}</li>)}
  </ul>
  <Password name="confirm" label="Confirm password" onValue={setConfirmation} mismatch={!!confirmation&&confirmation!==password}/>
  <button className="wl-primary" disabled={expired||password!==confirmation||!checks.every(rule=>rule.met)}>{action}</button>
 </>;
}
const titles:Record<string,string>={login:'Welcome back',activate:'Activate your account',reset:'Reset your password',otp:'Sign in with OTP',applicant:'Hospital application',choose:'Register with WELMITY'};
export default function Gateway({register,unavailable}:{register:string;unavailable:string}){
 const [mode,setMode]=useState(register||'login'),[busy,wait]=useState(true),[message,note]=useState('');
 const [email,address]=useState(''),[mobile,number]=useState(''),[byPhone,phone]=useState(false),[remember,save]=useState(false);
 const [ticket,setTicket]=useState(''),[masked,mask]=useState(''),[permit,allow]=useState(''),[end,deadline]=useState(0),[seconds,tick]=useState(0);
 const [session,setSession]=useState<Session|null>(null),[reset,success]=useState(false);
 const [requiredMobile,requireMobile]=useState(false);
 const initial=useRef<Promise<Session>|null>(null);
 const [enabled,enable]=useState<boolean|null>(null),[wa,selectWA]=useState(false),[linking,link]=useState(false),[proven,prove]=useState(false);
 const updating=mode==='mobile',changing=mode==='change',choosing=mode==='otp'||mode==='reset';
 const whatsapp=updating||wa||linking;
 useEffect(()=>{
  if(!(choosing||updating||mode==='activate')||enabled!==null)return;
  let live=true;post({op:'channels'}).then(v=>{if(live)enable(v.whatsapp===true)}).catch(()=>{if(live)enable(false)});
  return()=>{live=false};
 },[choosing,updating,mode,enabled]);
 function route(s:Session,automatic:boolean){
  if(automatic&&new URLSearchParams(location.search).get('portal')==='doctor'){
   if(s.workspaces.some(w=>w.href==='/portals/doctor')){
    const hint=new URLSearchParams(location.hash.slice(1)),next=new URLSearchParams();
    for(const key of ['page','workspace']){
     const value=hint.get(key)||'';
     if((key==='page'?/^[a-z-]{1,32}$/:/^[a-f0-9-]{36}$/).test(value))next.set(key,value);
    }
    location.replace('/portals/doctor?'+next);return;
   }
   automatic=false;
   note(s.workspaces.length?'Doctor Connect access is not active for this account.':'Doctor Connect · Sign in with an authorized account. Free registration is not yet open.');
  }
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
 function change(next:string){requireMobile(false);setMode(next);setTicket('');allow('');deadline(0);note('');phone(false);number('');success(false);save(false);selectWA(false);link(false);prove(false)}
 const login=mode==='login',activate=mode==='activate';
 const title=ticket?whatsapp?'Check WhatsApp':'Check your email':updating||linking?'Verify mobile number':changing?permit?'Set a new password':'Change password':session?'Choose a workspace':permit?activate?'Create your password':'Set a new password':titles[mode];
 const cooldown=Math.max(0,seconds-(whatsapp?210:510));
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return;
  const form=new FormData(e.currentTarget);wait(true);note('');
  try{
   if(session&&!updating&&!changing){await post({op:'logout',binding:session.binding});setSession(null);change('login');return}
   let result;
   if(permit&&!linking){
    const password=form.get('password'),confirm=form.get('confirm');
    if(!seconds||!validExternalPassword(password)||password!==confirm)return;
    result=await post({op:'finish',permit,password,confirm,remember});
   }
   else if(ticket)result=await post({op:'verify',ticket,code:form.get('code'),remember});
   else if(login)result=await post({op:'password',...(byPhone?{mobile}:{email}),password:form.get('current'),remember});
   else{
    const v=await post({op:'issue',purpose:mode,...(changing?{channel:'email',binding:session?.binding,password:form.get('current')}:whatsapp?{channel:'whatsapp',mobile,activation:permit,binding:session?.binding,password:form.get('current')}:{channel:'email',email,key:form.get('key')})});
    setTicket(v.ticket);mask(v.masked);deadline(Date.now()+v.expires*1000);tick(v.expires);return;
   }
   if(result.changed){setSession(null);change('login');note('Mobile number verified. All sessions were revoked. Sign in again.');return}
   if(result.permit){if(linking){prove(true);link(false)}else if(result.mobileRequired){requireMobile(true);link(true)}setTicket('');allow(result.permit);deadline(Date.now()+300000);tick(300);return}
   if(result.reset){setSession(null);change('login');success(true);return}
   change('login');route(await post({op:'workspaces'}),true);
  }catch(err){if(linking&&!ticket)change('activate');note(err instanceof Error?err.message:'Connection interrupted. Please retry.')}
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
   {(updating||linking)&&!ticket?<>
    {updating&&!session?<p>Sign in to your workspace and open Account to change your mobile number.</p>:enabled?<>
     <p>Request a WhatsApp code on a number you control. {updating?'Confirm your password first. Verification replaces your sign-in and recovery number and ends all sessions.':'Verify before setting your password.'}</p>
     <CountryPhoneInput patient value={mobile} onChange={number} required label="WhatsApp number"/>
     {updating&&<Password name="current" label="Current password"/>}
     <button className="wl-primary">Send WhatsApp code</button>
    </>:<p>{enabled===null?'Checking delivery…':'WhatsApp delivery is paused. Try again later.'}</p>}
    {linking&&(requiredMobile?<p>Doctor Connect requires the mobile number on your EMS registration. If unavailable, contact WELMITY before continuing.</p>:<button type="button" onClick={()=>link(false)}>Continue without a mobile number</button>)}
   </>:changing&&!ticket&&!permit?session?<><p>Confirm your current password to receive a code at your registered email. Changing your password signs you out everywhere.</p><Password name="current" label="Current password"/><button className="wl-primary">Send email code</button></>:<p>Sign in to change your password.</p>:
   session&&!updating&&!changing?<><p>Continue with your authorized account.</p>{session.workspaces.map(w=><a className="wl-choice" key={w.href} href={w.href}>{w.name} →</a>)}<button>Sign out</button></>:
   mode==='choose'?<>{portals.map(p=>p.id==='hospital'?<a key={p.id} className="wl-choice" href={registration}>Hospital · Free registration →</a>:<div key={p.id} className="wl-choice" aria-disabled="true">{p.name}<small>{p.id==='doctor'?'Free registration · not yet open':'Not yet available'}</small></div>)}</>:
   permit&&!ticket?<>{activate&&(proven?<p>WhatsApp ownership verified for {masked}.</p>:enabled?<button type="button" onClick={()=>link(true)}>Verify a WhatsApp number (optional)</button>:<p>You can add a WhatsApp number later in Account.</p>)}
    <NewPassword action={activate?'Activate account':changing?'Change password':'Reset password'} expired={!seconds}/>
    <small>{seconds?`Complete within ${time}`:'Verification expired. Start again.'}</small></>:
   ticket?<><p role="status">Request received. If eligible, check {whatsapp?'WhatsApp':'email'} at {masked} for a six-digit code. Delivery is not confirmed.</p>
    <label className="wl-field">{whatsapp?'WhatsApp':'Email'} verification code<input className="wl-pin" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required maxLength={6}/></label>
    <p>{seconds?`Code expires in ${time}`:'Code expired.'} Never share your code.</p>
    <button className="wl-primary" disabled={!seconds}>Verify and continue</button>
    <button type="button" disabled={cooldown>0} onClick={()=>change(mode)}>{cooldown?`Resend available in ${cooldown}s`:linking?'Restart activation':'Request another code →'}</button></>:
   <>{login?<div className="wl-switch">{['Email address','Mobile number'].map((v,i)=><button type="button" key={v} aria-pressed={byPhone===!!i} onClick={()=>{phone(!!i);note('')}}>{v}</button>)}</div>:
    <p>{activate?'Verify your invitation email and key first. You can then verify a WhatsApp number.':mode==='applicant'?'Start, resume or track a free application. This does not grant workspace access.':mode==='reset'?'Verify a registered contact to choose a new password.':'Use a one-time code instead of your password.'}</p>}
    {choosing&&<><div className="wl-switch"><button type="button" aria-pressed={!wa} onClick={()=>selectWA(false)}><span aria-hidden="true">✉ </span>Email</button><button type="button" disabled={!enabled} aria-pressed={wa} onClick={()=>selectWA(true)}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 17a10 10 0 1 1 4 4l-6 1zM8 7q1 8 9 10"/></svg> WhatsApp</button></div>{enabled===false&&<p>WhatsApp delivery is paused. Use email or contact support.</p>}</>}
    {(login&&byPhone)||wa?<CountryPhoneInput patient value={mobile} onChange={number} required label={wa?'Verified WhatsApp number':'Registered mobile number'}/>:
    <label className="wl-field">{mode==='applicant'?'Application email address':'Registered email address'}<input type="email" value={email} onChange={e=>address(e.target.value)} autoComplete="username" name="email" required maxLength={254}/></label>}
    {activate&&<label className="wl-field">Individual access key<input type="password" name="key" autoComplete="off" required maxLength={128}/></label>}
    {login?<><Password name="current" label="Password"/><div className="wl-row"><label title="Keep this session after closing the browser for up to eight hours"><input type="checkbox" checked={remember} onChange={e=>save(e.target.checked)}/> Remember me</label><button type="button" onClick={()=>change('reset')}>Forgot password?</button></div></>:
    <small>{wa?'Request a code via WhatsApp':'Email verification'}</small>}
    <button className="wl-primary">{login?'Sign in':wa?'Send WhatsApp code':'Send email code'} <span aria-hidden="true">→</span></button>
    {login&&<><div className="wl-row"><button type="button" onClick={()=>change('otp')}>Sign in with OTP</button><button type="button" onClick={()=>change('activate')}>First-time user?</button></div><div className="wl-row wl-bottom"><a href="/login?register=choose">Register</a><a href={registration}>Track application</a></div></>}
   </>}
   {mode==='reset'&&<p>Can’t access your email? <a href="/contact">Request assisted recovery</a>.</p>}
   {(!session||updating||changing)&&!login&&<div className="wl-row wl-bottom"><a href="/login">{session?'Back to workspace':'Back to sign in'}</a><a href="/contact">Get help</a></div>}
  </fieldset>
  {busy&&<small role="status">Please wait…</small>}
 </form>;
}

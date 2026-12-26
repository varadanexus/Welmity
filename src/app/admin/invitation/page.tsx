'use client';
import {useEffect,useState} from 'react';
import {passwordHelp} from '../../../lib/admin/password-policy.mjs';
export default function InvitationPage(){
 const [secret,setSecret]=useState(''),[busy,wait]=useState(false),[message,notify]=useState(''),[done,finish]=useState(false);
 useEffect(()=>{if(location.hash){setSecret(location.hash.slice(1));history.replaceState(history.state,'',location.pathname)}},[]);
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(!secret||busy)return;
  const data=new FormData(e.currentTarget);wait(true);
  try{
   const r=await fetch('/api/welmity-admin-invitation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'complete',token:secret,email:data.get('email'),password:data.get('password'),confirm:data.get('confirm')})});
   const b=await r.json();if(!r.ok||!b.ok)throw Error(b.error||'Invitation unavailable.');
   setSecret('');finish(true);notify('Account activated. Sign in with your new password.');
  }catch(e){notify((e as Error).message)}finally{wait(false)}
 }
 return <main style={{maxWidth:520,margin:'4rem auto',padding:24}}><h1>Complete WELMITY invitation</h1>
 {done?<a href="/admin">Sign in</a>:!secret?<p>Open the latest invitation from your email.</p>:<form className="wa-form" onSubmit={submit}>
 <label>Invited email<input required name="email" type="email" autoComplete="email"/></label><p>{passwordHelp}</p>
 <label>New password<input required type="password" name="password" autoComplete="new-password"/></label>
 <label>Confirm password<input required type="password" name="confirm" autoComplete="new-password"/></label>
 <button disabled={busy}>Activate account</button></form>}<p role="status">{message}</p></main>;
}
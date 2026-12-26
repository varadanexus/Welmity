'use client';
import Link from 'next/link';
import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import useSafeRefresh from './use-safe-refresh';
import {usePathname} from 'next/navigation';
import {allowedPage} from '../../lib/admin/page-policy';
import CommandShell from './command-shell';
import {canOpenAssignedWhatsApp,type CommandActor} from './command-navigation';
const ActorContext=createContext<CommandActor|null>(null);
export function useCommandActor(){return useContext(ActorContext);}
export default function CommandProtected({workspace,children}:{workspace:'security'|'account'|'whatsapp-assigned';children:ReactNode}){
 const pathname=usePathname();
 const [actor,setActor]=useState<CommandActor|null>(null),[error,setError]=useState('');
 useEffect(()=>{const ac=new AbortController();void(async()=>{try{const r=await fetch('/api/welmity-admin',{credentials:'same-origin',cache:'no-store',signal:ac.signal});if(ac.signal.aborted)return;if(r.status===401||r.status===403){window.location.replace('/admin');return;}if(!r.ok)throw Error('Unable to verify your session.');const v=await r.json();if(ac.signal.aborted)return;if(!v.actor||v.actor.must_change_password){window.location.replace('/admin');return;}setActor(v.actor);}catch(e){if(!ac.signal.aborted)setError(e instanceof Error?e.message:'Unable to verify your session.');}})();return()=>ac.abort()},[]);
 const sync=useSafeRefresh(async(mayApply,signal)=>{const r=await fetch('/api/welmity-admin',{credentials:'same-origin',cache:'no-store',signal});if(!mayApply())return;if(r.status===401){window.location.replace('/admin?sessionExpired=1');return;}if(r.status===403){setActor(null);setError('This page is no longer available.');return;}if(!r.ok)throw Error('Account synchronization unavailable.');const v=await r.json();if(!mayApply())return;if(!v.actor||v.actor.id!==actor?.id||v.actor.must_change_password){window.location.replace('/admin');return;}setActor(old=>JSON.stringify(old)===JSON.stringify(v.actor)?old:v.actor);},!!actor,'protected:'+workspace+':'+pathname+':'+(actor?.id??''),60000);
 async function logout(){try{const r=await fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'logout'})});if(!r.ok)throw Error('Sign out failed. Please retry.');window.location.replace('/admin');}catch(e){setError(e instanceof Error?e.message:'Sign out failed.');}}
 if(!actor || !pathname)return <div className="wa-splash" role="status"><img src="/brand/Welmity_Logo_Horizontal.webp" alt="WELMITY" width={260}/><p>{error||'Checking your administrator session…'}</p>{error&&<Link href="/admin" prefetch={false}>Return to sign-in</Link>}</div>;
 if(!allowedPage(actor,pathname.replace(/^\/admin\//,'').replace(/\/$/,'')))return <section><h1>Page not assigned</h1><Link href="/admin">Return to Command Centre</Link></section>;
 const assigned=workspace==='whatsapp-assigned';
 const assignedDenied=assigned&&(!canOpenAssignedWhatsApp(actor)||sync==='stale');
 return <CommandShell actor={sync==='stale'?{...actor,whatsapp_staff_read:false}:actor} workspace={workspace} page={assigned?'whatsapp-assigned-read':!actor.is_owner&&['/admin/security/role-policies','/admin/security/session-policies'].includes(pathname)?'__unavailable__':undefined} onLogout={logout}>{error&&<p role="alert" className="wa-error">{error}</p>}{sync==='stale'&&<p className="wa-small" role="status">Account synchronization unavailable. Showing last verified account information.</p>}{assignedDenied?<section className="wc-home"><h1>Assigned inbox unavailable</h1><p>Access requires an active approved staff role and enabled release controls. Refresh to check access again.</p><Link href="/admin" prefetch={false}>Return to Command Centre</Link></section>:!actor.is_owner&&['/admin/security/role-policies','/admin/security/session-policies'].includes(pathname)?<section className="wc-home"><h1>Access restricted</h1><p>This page is available to the owner only.</p><Link href="/admin/security" prefetch={false}>Return to Security Centre</Link></section>:<ActorContext.Provider value={actor}>{children}</ActorContext.Provider>}</CommandShell>;
}

import 'server-only';
import {cookies} from 'next/headers';
import {NextRequest} from 'next/server';
import {allowedPage,staticPages} from './page-policy';
import {canOpenAssignedWhatsApp} from '../../app/admin/command-navigation';
import {notFound,redirect} from 'next/navigation';
import {GET as readAdminIdentity} from '../../app/api/welmity-admin/route';
import type {CommandActor} from '../../app/admin/command-navigation';
import {adminOrigin} from './db';

// Invoke the existing identity reader in-process. Never forward arbitrary headers,
// use a client-supplied origin, cache the actor, or call the deployed website.
export async function pageIdentity():Promise<CommandActor|null>{
 const token=(await cookies()).get('welmity_admin_session');
 if(!token)redirect('/admin');
 const request=new NextRequest(new URL('/api/welmity-admin',adminOrigin()));
 request.cookies.set(token.name,token.value);
 const response=await readAdminIdentity(request);
 if(response.status===401)redirect('/admin');
 if(response.status===403)return null;
 if(!response.ok)throw Error('Unable to verify administrator access.');
 const {actor}=await response.json();
 if(!actor||!Array.isArray(actor.permissions))throw Error('Administrator identity unavailable.');
 if(actor.must_change_password)redirect('/admin');
 return actor;
}
const pageChecks:Record<string,()=>Promise<{GET:(r:NextRequest)=>Promise<Response>}>>={
 'email-verification':()=>import('../../app/api/welmity-admin-email/route'),
 'mobile-verification':()=>import('../../app/api/welmity-admin-mobile/route'),
 'security/mfa':()=>import('../../app/api/welmity-admin-mfa-policy/route'),
 'security/authenticator':()=>import('../../app/api/welmity-admin-mfa/route'),
 'security/mfa/recovery-codes':()=>import('../../app/api/welmity-admin-mfa-recovery-codes/route'),
 'security/devices':()=>import('../../app/api/welmity-admin-devices/route'),
 'security/sessions':()=>import('../../app/api/welmity-admin-sessions/route'),
 'security/role-policies':()=>import('../../app/api/welmity-admin-mfa-role-policy/route'),
 'security/session-policies':()=>import('../../app/api/welmity-admin-session-policy/route'),
 'security/alerts':()=>import('../../app/api/welmity-admin-security-alerts/route'),
 'security/alert-policy':()=>import('../../app/api/welmity-admin-alert-policy/route'),
 'security/auto-alerts':()=>import('../../app/api/welmity-admin-auto-alerts/route'),
};
export async function requireStaticPage(key:string){
 const user=await pageIdentity();
 if(!user||!staticPages.includes(key)||user.qa_account&&key!=='account'||!allowedPage(user,key))notFound();
 if((key==='security/role-policies'||key==='security/session-policies')&&!user.is_owner)notFound();
 if(key==='whatsapp-assigned'&&!canOpenAssignedWhatsApp(user))notFound();
 if(Object.hasOwn(pageChecks,key)){
  const t=(await cookies()).get('welmity_admin_session');if(!t)redirect('/admin');
  const req=new NextRequest(new URL('/admin/'+key,adminOrigin()));req.cookies.set(t.name,t.value);
  const res=await (await pageChecks[key]()).GET(req);await res.body?.cancel();
  if(res.status===401)redirect('/admin');if(res.status===403||res.status===404)notFound();
  if(!res.ok)throw Error('Unable to confirm page eligibility.');
 }
}

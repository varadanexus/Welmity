import type {PoolClient} from 'pg';
import type {NextRequest} from 'next/server';
import {adminOrigin} from './db';
import {sha} from './security';
import {validAdminSessionToken,productionTotp} from './otp-login';
import {mfaSessionToken,mfaEligible,mfaLocal} from './mfa-policy';
import {allowedPage} from './page-policy';
import {effectiveGrants} from './staff-access-db';
import {resolveAdministrator} from './administrator';
import {trialEnabled,eligible} from './mfa-enrollment';
import {rolePolicyEnabled} from './mfa-role-policy';
import {sessionTimeoutEnabled} from './session-timeout-policy';
import {sessionCentreEnabled} from './session-policy';
import {devicesEnabled} from './device-policy';
import {recoveryCodesEnabled} from './mfa-recovery-codes';
import {alertCentreEnabled} from './security-notice';
import {policySimulationEnabled} from './alert-policy';
import {autoAlertsEnabled} from './auto-alert-policy';

type Principal={id:string;permissions:string[];is_owner:boolean;must_change_password:boolean;qa_account?:boolean};
export async function securityAccess(c:PoolClient,a:Principal,t:string){
 const securityPages:string[]=[];
 if(a.qa_account||a.must_change_password)return {securityPages,managedSession:false};
 const env=process.env;
 const row=(await c.query(`select u.email,u.email_verified_at is not null verified,s.trial_absolute_until is not null managed,
 exists(select from welmity_admin.admin_mfa_active f where f.user_id=u.id) enrolled
 from welmity_admin.sessions s join welmity_admin.users u on u.id=s.user_id
 where s.token_hash=$1 and u.id=$2 and s.expires_at>clock_timestamp() and u.active and not u.qa_account and not u.must_change_password`,[sha(t),a.id])).rows[0];
 if(!row)return {securityPages,managedSession:false};
 const strong=row.enrolled===true&&mfaSessionToken(t,env);
 const add=(page:string,enabled:boolean)=>{if(enabled&&allowedPage(a,'security/'+page))securityPages.push('security/'+page)};
 if(!row.enrolled||strong){
  add('role-policies',a.is_owner&&rolePolicyEnabled(env));
  add('session-policies',a.is_owner&&sessionTimeoutEnabled(env));
  add('authenticator',trialEnabled(env)&&eligible(env,row.email,row.verified,a.is_owner));
  if(mfaEligible(env,row.email,row.verified,a.is_owner)){
   add('mfa',productionTotp(env)||mfaLocal(env));
   if(strong){
    add('mfa/recovery-codes',recoveryCodesEnabled(env));
    add('sessions',sessionCentreEnabled(env));add('devices',devicesEnabled(env));
    add('alerts',alertCentreEnabled(env));add('alert-policy',policySimulationEnabled(env));add('auto-alerts',autoAlertsEnabled(env));
   }
  }
 }
 return {securityPages,managedSession:row.managed===true&&sessionTimeoutEnabled(env)};
}

// Called inside the locked transaction, including the final delivery recheck.
export async function requireSecurity(c:PoolClient,r:NextRequest,page:string,fail:(status:number,message:string)=>never){
 const t=r.cookies.get('welmity_admin_session')?.value;
 if(!validAdminSessionToken(t,process.env.NODE_ENV,adminOrigin().origin,process.env.WELMITY_ADMIN_OTP_LOGIN_ENABLED))fail(401,'Sign in required.');
 const hash=sha(t);
 await c.query("select set_config('welmity.register_session',$1,true)",[hash]);
 const a=(await c.query<Principal>(`select u.id,r.is_owner,u.must_change_password,u.qa_account,${effectiveGrants} as permissions
 from welmity_admin.sessions s join welmity_admin.users u on u.id=s.user_id join welmity_admin.roles r on r.id=u.role_id
 where s.token_hash=$1 and s.expires_at>clock_timestamp() and u.active and not u.qa_account and not u.must_change_password for update of u,r`,[hash])).rows[0];
 if(!a||!Array.isArray(a.permissions))fail(403,'Security access unavailable.');
 await resolveAdministrator(c,a);
 if(!(await securityAccess(c,a,t)).securityPages.includes(page))fail(403,'Page permission or MFA sign-in required.');
}

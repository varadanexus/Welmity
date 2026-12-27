import {productionTotp} from './otp-login';
import type {PoolClient} from 'pg';
import {sessionTimeoutEnabled} from './session-timeout-policy';
const S='welmity_admin.';
// Run only after successful MFA in the existing authentication transaction.
export async function issueTimedMfaSession(c:PoolClient,user:string,hash:string):Promise<boolean>{
 if(!sessionTimeoutEnabled(process.env))return false;
 // Migration 166 bounds every session issuer. Before installation honor the existing individual limit.
 if(productionTotp(process.env)&&(await c.query("select to_regprocedure('welmity_admin.security_session_bounds_v1()') is not null installed")).rows[0].installed)return false;
 const p=(await c.query<{absolute_minutes:number;idle_minutes:number}>(`select p.absolute_minutes,p.idle_minutes from ${S}admin_session_role_policies p join ${S}users u on u.id=p.trial_user_id and u.role_id=p.role_id join ${S}roles r on r.id=u.role_id join ${S}admin_mfa_active a on a.user_id=u.id where u.id=$1 and (u.email=$2 or $3::boolean) and u.email_verified_at is not null and u.active and not u.must_change_password and not r.is_owner`,[user,process.env.WELMITY_ADMIN_OTP_TEST_EMAIL??'',productionTotp(process.env)])).rows[0];
 if(!p)return false;
 await c.query(`insert into ${S}sessions(token_hash,user_id,created_at,expires_at,trial_absolute_until,trial_idle_minutes) values($1,$2,statement_timestamp(),statement_timestamp()+make_interval(mins=>$3::int),statement_timestamp()+make_interval(mins=>$4::int),$3::int)`,[hash,user,p.idle_minutes,p.absolute_minutes]);return true;
}

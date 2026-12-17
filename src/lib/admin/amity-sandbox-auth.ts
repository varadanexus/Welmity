import {NextRequest} from 'next/server';
import {adminOrigin,transaction} from './db';
import {validAdminSessionToken} from './otp-login';
import {sha} from './security';
import {readLiveFlags} from './amity-live-db';
// The existing restricted database role and session format are reused. No secret is returned.
export async function sandboxOwner(request:Request):Promise<boolean>{
 try{
  if(process.env.AMITY_MANAGED_POLICY!=='true'||request.headers.get('origin')!==adminOrigin().origin)return false;
  if(process.env.NODE_ENV==='production'){const f=await readLiveFlags();if(!f?.sandbox||!f.master)return false;}else if(process.env.NODE_ENV!=='development')return false;
  const t=new NextRequest(request.url,{headers:request.headers}).cookies.get('welmity_admin_session')?.value;
  if(!t||!validAdminSessionToken(t,process.env.NODE_ENV,adminOrigin().origin,process.env.WELMITY_ADMIN_OTP_LOGIN_ENABLED))return false;
  return await transaction(async c=>(await c.query(`select 1 from welmity_admin.sessions s join welmity_admin.users u on u.id=s.user_id join welmity_admin.roles r on r.id=u.role_id where s.token_hash=$1 and s.expires_at>now() and u.active and not u.must_change_password and r.is_owner`,[sha(t)])).rowCount===1);
 }catch{return false;}
}

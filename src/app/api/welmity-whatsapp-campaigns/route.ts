import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import {adminOrigin,transaction} from '../../../lib/admin/db';
import {sha} from '../../../lib/admin/security';
import {validAdminSessionToken} from '../../../lib/admin/otp-login';
import {effectiveGrants} from '../../../lib/admin/staff-access-db';
import {resolveAdministrator} from '../../../lib/admin/administrator';
import {permitsCommunication} from '../../../lib/admin/communication-access';
import {campaignRequest} from '../../../lib/server/whatsapp-campaign-store';
import {campaignOperation} from '../../../lib/server/whatsapp-campaign-access';
import {RequestError,fail} from '../../../lib/server/whatsapp-directory-access';

export const runtime='nodejs';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}});
// POST for searches as well: no contact queries or selections in URLs.
export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();

 try{
  if(r.headers.get('origin')!==adminOrigin().origin)fail(403,'Invalid origin.');
  const token=r.cookies.get('welmity_admin_session')?.value;
  if(!token)return reply({error:'Sign in first.'},401);
  if(!r.body||r.headers.get('content-type')?.split(';')[0]!=='application/json')return reply({error:'JSON required.'},400);
  const reader=r.body.getReader(),chunks:Uint8Array[]=[];let bytes=0;
  for(;;){const p=await reader.read();if(p.done)break;bytes+=p.value.length;
   if(bytes>524288){await reader.cancel();fail(413,'Selection too large.')}chunks.push(p.value)}
  let body;try{body=JSON.parse(Buffer.concat(chunks).toString())}catch{return reply({error:'Invalid request.'},400)}
  return reply(await transaction(async c=>{
   if(body?.op==='assignedRuns'){
    if((await c.query(`select to_regprocedure('welmity_admin.wc_open(text,text,uuid,boolean)') is not null ready`)).rows[0].ready)fail(409,'Reload the campaign register.');
    if(!validAdminSessionToken(token,process.env.NODE_ENV,adminOrigin().origin,process.env.WELMITY_ADMIN_OTP_LOGIN_ENABLED))fail(401,'Sign in first.');
    const op=body.action;
    if(op!=='view'&&op!=='pause'&&op!=='cancel')fail(400,'Invalid campaign action.');
    if(op!=='view'&&(body.confirm!==true||typeof body.version!=='string'||typeof body.id!=='string'||!/^[a-f0-9-]{36}$/.test(body.id)))fail(400,'Confirm the current run.');
    const staff=(await c.query(`select r.is_owner,u.must_change_password,u.qa_account,${effectiveGrants} permissions from welmity_admin.sessions s
     join welmity_admin.users u on u.id=s.user_id join welmity_admin.roles r on r.id=u.role_id
     where s.token_hash=$1 and s.expires_at>now() and u.active and not r.is_owner`,[sha(token)])).rows[0];
    if(!staff||!permitsCommunication(staff,op==='view'?'whatsapp-campaigns.view':op==='pause'?'whatsapp-campaigns.pause':'whatsapp-campaigns.cancel'))fail(403,'Assigned campaign access required.');
    if(!(await c.query(`select to_regprocedure('welmity_admin.wa_assigned_runs(text,text,uuid,text)') is not null ready`)).rows[0]?.ready)fail(503,'Assigned campaign operations are not installed.');
    return (await c.query('select welmity_admin.wa_assigned_runs($1,$2,$3,$4) result',[sha(token),op,op==='view'?null:body.id,op==='view'?null:body.version])).rows[0].result;
   }
   if(!validAdminSessionToken(token,process.env.NODE_ENV,adminOrigin().origin,process.env.WELMITY_ADMIN_OTP_LOGIN_ENABLED))fail(401,'Sign in first.');
    if(!['authority','reauthorize','saveControls','releaseStop','emergency','launch','pause','resume','cancel','preferenceChange','campaignGrant','assign','reassign','unassign'].includes(body?.op))await c.query('set transaction isolation level repeatable read');
   // Session UPDATE RLS is trial-only. wc_open/wc_admin lock the live session as definer.
   const user=(await c.query(`select u.id,r.is_owner,u.must_change_password,u.qa_account,${effectiveGrants} permissions,
    to_regprocedure('welmity_admin.wc_open(text,text,uuid,boolean)') is not null installed
    from welmity_admin.sessions s join welmity_admin.users u on u.id=s.user_id
    join welmity_admin.roles r on r.id=u.role_id where s.token_hash=$1 and s.expires_at>clock_timestamp()
    and u.active and not u.qa_account and not u.must_change_password for share of u,r`,[sha(token)])).rows[0];
   if(!user)fail(401,'An active administration session is required.');
   await c.query("select set_config('welmity.register_session',$1,true)",[sha(token)]);
   await resolveAdministrator(c,user);
   if(!permitsCommunication(user,'whatsapp-campaigns.view'))fail(403,'Campaign access required.');
   if(!user.is_owner&&['launch','schedule','resume','releaseStop','saveControls'].includes(body?.op))fail(403,'Staff campaign activation is not released.');
   const owner=user.id;
   if(['saveControls','releaseStop','launch','resume'].includes(body?.op)&&!(await c.query(`select 1 from welmity_admin.sessions where user_id=$1 and token_hash=$2 and created_at>=clock_timestamp()-interval '10 minutes' and expires_at>clock_timestamp()`,[owner,sha(token)])).rowCount)fail(403,'Sign in again before enabling or launching campaigns.');
   await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[owner]);
    if(body?.op==='reauthorize'){
     if(!user.is_owner||!user.installed||typeof body.id!=='string'||!/^[a-f0-9-]{36}$/i.test(body.id)||typeof body.review!=='string'||!/^[a-f0-9-]{36}$/i.test(body.review)||!(await c.query(`select 1 from welmity_admin.sessions where user_id=$1 and token_hash=$2 and created_at>=clock_timestamp()-interval '10 minutes' and expires_at>clock_timestamp()`,[owner,sha(token)])).rowCount)fail(403,'Owner reauthorization requires a recent sign-in.');
     if(body.group!==false||body.confirm!==true||body.id!==body.target?.id)fail(400,'Confirm the reviewed run.');
     if(!(await c.query(`select to_regprocedure('welmity_admin.wc_recheck(text)') is not null and to_regprocedure('welmity_admin.wc_authority_ready()') is not null ready`)).rows[0]?.ready)fail(503,'Campaign reauthorization is not installed.');
     return campaignOperation(c,user,sha(token),body);
    }
    if(body?.op==='authority'){
     if(!user.is_owner)fail(403,'Owner required.');
     if(!['people','inspect','workspace','remove','grant','revoke'].includes(body.mode))fail(400,'Unknown authority operation.');
     if(!user.installed||!(await c.query(`select to_regprocedure('welmity_admin.wc_admin(text,jsonb)') is not null and to_regprocedure('welmity_admin.wc_authority_ready()') is not null ready`)).rows[0]?.ready)fail(503,'Campaign authority administration is not installed.');
     if(!(await c.query('select welmity_admin.wc_authority_ready() ready')).rows[0]?.ready)fail(503,'Campaign authority safeguards unavailable.');
     await c.query("select set_config('welmity.campaign_session',$1,true)",[sha(token)]);
     return (await c.query('select welmity_admin.wc_admin($1,$2::jsonb) result',[sha(token),JSON.stringify(body)])).rows[0].result;
    }
    // Selector branches (directory, audience, sources, templates and options)
    // use the same transaction-bound workspace/resource authorization as every
    // other campaign operation. Never service them from a separate broad query.
    if(user.installed)return campaignOperation(c,user,sha(token),body);
   if(!user.is_owner||['assign','reassign','unassign','collaborators'].includes(body?.op))fail(503,'Campaign delegation is not installed.');
   return campaignRequest(c,owner,body);
  }));
 }catch(e){
  if(e instanceof RequestError)return reply({error:e.message},e.status);
  if(['42501','P0002'].includes((e as {code:string}).code))return reply({error:'Campaign assignment or recent sign-in required.'},403);
  if(['40001','23505','23503','40P01'].includes((e as {code:string}).code))return reply({error:'Data changed. Reopen and review before saving.'},409);
  return reply({error:'Campaigns unavailable. Retry or check the campaign migration.'},503);
 }
}
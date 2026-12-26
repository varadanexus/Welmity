import {NextRequest,NextResponse} from 'next/server';
import {adminOrigin,transaction} from '../../../lib/admin/db';
import {sha} from '../../../lib/admin/security';
import {campaignRequest} from '../../../lib/server/whatsapp-campaign-store';
import {RequestError,fail} from '../../../lib/server/whatsapp-directory-access';

export const runtime='nodejs';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}});
// POST for searches as well: no contact queries or selections in URLs.
export async function POST(r:NextRequest){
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
   if(!['saveControls','releaseStop','emergency','launch','pause','resume','cancel','preferenceChange','campaignGrant'].includes(body?.op))await c.query('set transaction isolation level repeatable read');
   const owner=(await c.query(`select u.id from welmity_admin.sessions s join welmity_admin.users u on u.id=s.user_id
    join welmity_admin.roles ro on ro.id=u.role_id where s.token_hash=$1 and s.expires_at>now()
    and u.active and not u.qa_account and not u.must_change_password and ro.is_owner`,[sha(token)])).rows[0]?.id;
   if(!owner)fail(403,'Owner access required.');
   if(['saveControls','releaseStop','launch','resume'].includes(body?.op)&&!(await c.query(`select 1 from welmity_admin.sessions where user_id=$1 and token_hash=$2 and created_at>=clock_timestamp()-interval '10 minutes' and expires_at>clock_timestamp()`,[owner,sha(token)])).rowCount)fail(403,'Sign in again before enabling or launching campaigns.');
   await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[owner]);
   return campaignRequest(c,owner,body);
  }));
 }catch(e){
  if(e instanceof RequestError)return reply({error:e.message},e.status);
  if(['40001','23505','23503','40P01'].includes((e as {code:string}).code))return reply({error:'Data changed. Reopen and review before saving.'},409);
  return reply({error:'Campaigns unavailable. Retry or check the campaign migration.'},503);
 }
}
import {NextRequest,NextResponse} from 'next/server';
import {transaction,adminOrigin} from '../../../lib/admin/db';
import {sha} from '../../../lib/admin/security';
import {validAdminSessionToken} from '../../../lib/admin/otp-login';
import {openInboxText} from '../../../lib/server/whatsapp-live-inbox-crypto';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const out=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store, private','X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin'}});
const uuid=(v:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
type Thread={id:string;reference:string;category:string;status:string;updated_at:string};
type Stored={id:string;direction:'inbound'|'outbound';provider_message_sid:string;dispatch_request_id:string;body_ciphertext:string;key_fingerprint:string;occurred_at:string;content_removed_at:string|null};
const project=(t:Thread)=>({id:t.id,reference:t.reference,category:t.category,status:t.status,updatedAt:t.updated_at});
export async function GET(r:NextRequest){
 try{
  if(process.env.WELMITY_WHATSAPP_STAFF_READ_ENABLED!=='true')return out({error:'Assigned inbox unavailable.'},403);
  const origin=r.headers.get('origin'),site=r.headers.get('sec-fetch-site');
  if((origin&&origin!==adminOrigin().origin)||(site&&site!=='same-origin'&&site!=='none'))return out({error:'Assigned inbox unavailable.'},403);
  const token=r.cookies.get('welmity_admin_session')?.value;
  if(!token||!validAdminSessionToken(token,process.env.NODE_ENV,adminOrigin().origin,process.env.WELMITY_ADMIN_OTP_LOGIN_ENABLED))return out({error:'Sign in first.'},401);
  const id=r.nextUrl.searchParams.get('conversation');
  if(id!==null&&!uuid(id))return out({error:'Invalid request.'},400);
  return await transaction(async c=>{
   const staff=(await c.query(`select u.id from welmity_admin.sessions s
   join welmity_admin.users u on u.id=s.user_id join welmity_admin.roles ro on ro.id=u.role_id
   where s.token_hash=$1 and s.expires_at>now() and u.active and not u.must_change_password and not ro.is_owner`,[sha(token)])).rows[0];
   if(!staff)return out({error:'Assigned inbox unavailable.'},403);
   await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[staff.id]);
   if(id===null){
    const v=(await c.query('select welmity_admin.whatsapp_live_staff_threads() as value')).rows[0]?.value as {items:Thread[]}|null;
    if(!v)return out({error:'Assigned inbox unavailable.'},403);
    return out({ok:true,items:v.items.slice(0,100).map(project),hasMore:v.items.length>100});
   }
   const v=(await c.query('select welmity_admin.whatsapp_live_staff_thread($1::uuid) as value',[id])).rows[0]?.value as {conversation:Thread;messages:Stored[]}|null;
   if(!v)return out({error:'Conversation unavailable.'},404);
   const messages=v.messages.slice(0,100).reverse().map(m=>{
    let text:string|null=null;
    if(m.content_removed_at===null)try{text=openInboxText(m.direction==='inbound'?m.provider_message_sid:m.dispatch_request_id,m.body_ciphertext,m.key_fingerprint,m.direction)}catch{}
    return {id:m.id,direction:m.direction,text,occurredAt:m.occurred_at,contentRemoved:m.content_removed_at!==null};
   });
   return out({ok:true,conversation:project(v.conversation),messages,hasOlder:v.messages.length>100});
  });
 }catch{return out({error:'Assigned inbox unavailable.'},503)}
}

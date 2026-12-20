import {NextRequest,NextResponse} from 'next/server';
import type {PoolClient} from 'pg';
import {transaction,adminOrigin} from '../../../lib/admin/db';
import {sha} from '../../../lib/admin/security';
import {catalogueIdentity,CatalogueError,fetchCatalogue} from '../../../lib/server/whatsapp-content-api';
import {catalogue,reserve,finish} from '../../../lib/server/whatsapp-template-store';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const response=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}});
class AccessDenied extends Error {}
function error(e:unknown){return e instanceof AccessDenied?response({error:'owner_required'},403):response({error:'unavailable'},503)}
async function owner(c:PoolClient,r:NextRequest){
 const token=r.cookies.get('welmity_admin_session')?.value;
 if(!token)throw new AccessDenied();
 const actor=(await c.query(`select u.id from welmity_admin.sessions s join welmity_admin.users u on u.id=s.user_id
  join welmity_admin.roles ro on ro.id=u.role_id where s.token_hash=$1 and s.expires_at>now()
  and u.active and not u.must_change_password and ro.is_owner`,[sha(token)])).rows[0];
 if(!actor)throw new AccessDenied();
 await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[actor.id]);
 return String(actor.id);
}
export async function GET(r:NextRequest){
 try{
  const id=r.nextUrl.searchParams.get('id');
  if(id!==null&&!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))return response({error:'invalid_id'},400);
  const result=await transaction(async c=>{
   await c.query('set transaction isolation level repeatable read, read only');
   await owner(c,r);
   return catalogue(c,catalogueIdentity(),id);
  });
  return id&&!result.items.length?response({error:'not_found'},404):response(result);
 }catch(e){return error(e)}
}
export async function POST(r:NextRequest){
 try{
  if(r.headers.get('origin')!==adminOrigin().origin||r.headers.get('x-welmity-action')!=='sync')throw new AccessDenied();
  const {binding,id,actor}=await transaction(async c=>{
   const actor=await owner(c,r),{binding}=catalogueIdentity();
   return {actor,binding,id:await reserve(c,binding,actor)};
  });
  if(!id)return response({error:'running'},409);
  const publish=(outcome:string,entries?:Awaited<ReturnType<typeof fetchCatalogue>>)=>transaction(async c=>{
   if(await owner(c,r)!==actor)throw new AccessDenied();
   await finish(c,binding,id,outcome,entries);
  });
  try{
   const entries=await fetchCatalogue();
   await publish('success',entries);
   return response({ok:true});
  }catch(e){
   if(e instanceof AccessDenied)throw e;
   const outcome=e instanceof CatalogueError?e.message:'failed';
   await publish(outcome);
   return response({error:outcome},outcome==='rate_limited'?429:502);
  }
 }catch(e){return error(e)}
}
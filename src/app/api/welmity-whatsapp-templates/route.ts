import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import {choices,configure,MessagingError} from '../../../lib/server/whatsapp-template-access';
import type {PoolClient} from 'pg';
import {transaction,adminOrigin} from '../../../lib/admin/db';
import {sha} from '../../../lib/admin/security';
import {catalogueIdentity,CatalogueError,fetchCatalogue} from '../../../lib/server/whatsapp-content-api';
import {catalogue,reserve,finish} from '../../../lib/server/whatsapp-template-store';
import {changeDraft,DraftError,drafts} from '../../../lib/server/whatsapp-template-drafts';
import {templateControl,templateManagement} from '../../../lib/server/whatsapp-template-submission';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const response=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}});
class AccessDenied extends Error {}
function error(e:unknown){
 if(e instanceof MessagingError)return response({error:e.message},409);
 if((e as {code?:string})?.code==='40001')return response({error:'Refresh the template before saving.'},409);
 if((e as {code?:string})?.code==='PWO02')return response({error:'conflict'},409);
 if(e instanceof DraftError)return response({error:e.message},e.message==='invalid'?400:409);
 if((e as {code?:string})?.code==='23505')return response({error:'duplicate'},409);
 return e instanceof AccessDenied?response({error:'owner_required'},403):response({error:'unavailable'},503);
}
async function draftBody(r:NextRequest){
 if(!r.headers.get('content-type')?.startsWith('application/json')||!r.body)throw new DraftError('invalid');
 const reader=r.body.getReader(),chunks:Uint8Array[]=[];let total=0;
 for(;;){const p=await reader.read();if(p.done)break;total+=p.value.byteLength;
  if(total>32768){await reader.cancel();throw new DraftError('invalid')}chunks.push(p.value)}
 try{const b=JSON.parse(Buffer.concat(chunks).toString());if(b&&typeof b==='object'&&!Array.isArray(b))return b as Record<string,unknown>}catch{}
 throw new DraftError('invalid');
}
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
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();

 try{
  if(r.nextUrl.searchParams.get('view')==='management')return response(await transaction(async c=>{
   await c.query('set transaction isolation level repeatable read, read only');
   await owner(c,r);return templateManagement(c);
  }));
  const id=r.nextUrl.searchParams.get('id');
  if(id!==null&&!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))return response({error:'invalid_id'},400);
  const result=await transaction(async c=>{
   await c.query('set transaction isolation level repeatable read, read only');
   await owner(c,r);
   const result=await catalogue(c,catalogueIdentity(),id);
    if((await c.query("select to_regclass('welmity_admin.wa_template_grants') is not null as ready")).rows[0]?.ready){
     const options=new Map((await choices(c,id)).map(({item})=>[item.id,item]));
     for(const t of result.items){
      const option=options.get(t.id);
      if(option)t.messaging=id?option:{enabled:option.enabled,reason:option.reason};
     }
    }
   if(id||r.nextUrl.searchParams.get('drafts')!=='1')return result;
   const local=await drafts(c);
   // A missing control migration must not prevent reading the catalogue or local drafts.
   await c.query('savepoint template_gate');
   const gate=await templateControl(c).catch(async()=>{await c.query('rollback to template_gate');return null});
   return {...result,...local,enabled:gate?.application===true&&gate.infrastructure===true,infrastructure:gate?.infrastructure??null};
  });
  return id&&!result.items.length?response({error:'not_found'},404):response(result);
 }catch(e){return error(e)}
}
export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();

 try{
  if(r.headers.get('origin')!==adminOrigin().origin)throw new AccessDenied();
  if(r.headers.get('x-welmity-action')==='messaging'){
   const b=await draftBody(r);
   return response(await transaction(async c=>configure(c,await owner(c,r),b)));
  }
  if(r.headers.get('x-welmity-action')==='template-control'){
   const b=await draftBody(r);
   return response(await transaction(async c=>{
    await owner(c,r);
    if(!Number.isSafeInteger(b.revision)||typeof b.enabled!=='boolean'||(b.enabled&&b.confirm!==true))throw new DraftError('invalid');
    await c.query('select welmity_admin.whatsapp_save_template_control($1,$2,$3)',[b.revision,b.enabled,b.confirm===true]);
    return templateManagement(c);
   }));
  }
  if(r.headers.get('x-welmity-action')==='draft'){
   const body=await draftBody(r);
   const result=await changeDraft(c=>owner(c,r),body);
   return response({draft:result});
  }
  if(r.headers.get('x-welmity-action')!=='sync')throw new AccessDenied();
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
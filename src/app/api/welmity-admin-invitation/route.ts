import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import {POST as administer} from '../welmity-admin/route';
import {authTransaction,adminOrigin} from '../../../lib/admin/db';
import {sha,hashPassword} from '../../../lib/admin/security';
import {validNewPassword} from '../../../lib/admin/password-recovery';
import {passwordHelp} from '../../../lib/admin/password-policy.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const error=(message:string,status:number)=>NextResponse.json({error:message},{status,headers:{'Cache-Control':'no-store, private'}});
export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{
 if(r.headers.get('origin')!==adminOrigin().origin||!r.headers.get('content-type')?.startsWith('application/json'))return error('Invalid request.',403);
 const raw=await r.text();if(raw.length>4096)return error('Request too large.',413);
 const b=JSON.parse(raw);
 if(['status','invite','issue','cancel','reissue'].includes(b?.action)){
  // Use the same actor, profile, page, permission, scope and review checks as the register.
  return await administer(new NextRequest(new URL('/api/welmity-admin',adminOrigin()),{method:'POST',headers:{origin:adminOrigin().origin,'content-type':'application/json',cookie:r.headers.get('cookie')??''},body:JSON.stringify({...b,action:'business-admin',module:'users',op:b.action,employee:b.userId})}));
 }
 if(b?.action!=='complete'||typeof b.token!=='string'||!/^[-_a-zA-Z0-9]{43}$/.test(b.token)||typeof b.email!=='string'||b.email.length>254)return error('Invalid invitation.',400);
 if(!validNewPassword(b.password,b.confirm))return error(b.password!==b.confirm?'Passwords must match.':passwordHelp,400);
 const digest=sha(b.token),email=b.email.trim().toLowerCase();
 const id=await authTransaction(async c=>{
  if(!(await c.query("select to_regprocedure('welmity_admin.staff_invitation_delivery(uuid,text,boolean)') is not null ready")).rows[0]?.ready)throw Error();
  if(!(await c.query('select welmity_admin.staff_invitation_valid($1,$2) ok',[email,digest])).rows[0]?.ok)return null;
  return (await c.query('select welmity_admin.staff_invitation_complete($1,$2,$3) id',[email,digest,await hashPassword(b.password)])).rows[0]?.id;
 });
 if(!id)return error('Invalid, expired or already used invitation.',401);
 return NextResponse.json({ok:true},{headers:{'Cache-Control':'no-store, private'}});
}catch{return error('Invitation unavailable.',503)}}
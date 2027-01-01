import {NextRequest,NextResponse} from 'next/server';
import {adminOrigin} from '@/lib/admin/db';
import {cookie,binding,doctorAccount} from '@/lib/server/external-session';

const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex','Vary':'Cookie'}});
export async function POST(r:NextRequest){
 try{
  if(r.headers.get('origin')!==adminOrigin().origin||r.headers.get('content-type')!=='application/json')return reply({},403);
  const token=r.cookies.get(cookie)?.value||'';
  if(!token)return reply({},401);
  const page=r.nextUrl.searchParams.get('page')||'dashboard',workspace=r.nextUrl.searchParams.get('workspace')||'';
  const data=await doctorAccount(token,page.slice(0,48),workspace.length===36?workspace:undefined);
  return data?reply({...data,binding:binding(token)}):reply({},403);
 }catch{return reply({},503)}
}
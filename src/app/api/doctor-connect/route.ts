import {NextRequest,NextResponse} from 'next/server';
import {adminOrigin} from '@/lib/admin/db';
import {cookie,binding,doctorAccount} from '@/lib/server/external-session';
import {destination,destinations,hospitalPage} from '@/lib/doctor-portal';

const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex','Vary':'Cookie'}});
export async function POST(r:NextRequest){
 try{
  if(r.headers.get('origin')!==adminOrigin().origin||r.headers.get('content-type')!=='application/json')return reply({},403);
  const token=r.cookies.get(cookie)?.value||'';
  if(!token)return reply({},401);
  const page=r.nextUrl.searchParams.get('page')||'dashboard',workspace=r.nextUrl.searchParams.get('workspace')||'';
  const target=destination(page);
  const gate=hospitalPage(target.id)?'affiliations':target.gate==='affiliations'?'account':target.gate;
  const data=await doctorAccount(token,gate,workspace.length===36?workspace:undefined);
  if(!data)return reply({},403);
  // Clinical destinations are presentation only: no patient or appointment entitlement.
  const pages=destinations.filter(d=>data.pages.includes(d.gate)).map(d=>d.id);
  const selected=pages.includes(target.id)&&data.page===gate?target.id:'home';
  return reply({...data,version:1,pages,page:selected,binding:binding(token)});
 }catch{return reply({},503)}
}
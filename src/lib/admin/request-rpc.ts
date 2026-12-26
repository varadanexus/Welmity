import 'server-only';
import {NextResponse,type NextRequest} from 'next/server';
import {servicePool} from './runtime-profile';
import {validBrowserToken} from './otp-login';
import {adminOrigin} from './db';
const reply=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'}});
export async function isolatedRequest(r:NextRequest){
 const proof=r.cookies.get('welmity_admin_session')?.value;
 // Prefixed sessions require additional environment/policy evidence. Until the
 // database can enforce it too, do not accept them via the restricted RPC.
 if(!validBrowserToken(proof))return reply({error:'Sign in required.'},401);
 let body:Record<string,unknown>;
 if(r.method==='GET'){
  const q=r.nextUrl.searchParams;if([...q.keys()].some(k=>k!=='module')||q.getAll('module').length>1)return reply({error:'Invalid selector.'},400);
   const action=q.get('module')??'identity';if(!['identity','users','audit','roles','dashboard'].includes(action))return reply({error:'Module not available for scoped requests.'},403);body={action};
 }else{
  if(r.headers.get('origin')!==adminOrigin().origin||r.nextUrl.search||!r.headers.get('content-type')?.startsWith('application/json'))return reply({error:'Invalid scoped request.'},403);
  const raw=await r.text();if(raw.length>20000)return reply({error:'Request too large.'},413);
  try{body=JSON.parse(raw);if(!body||Array.isArray(body)||typeof body!=='object')throw Error();}catch{return reply({error:'Invalid request.'},400);}
   if(r.method!=='POST'||body.action!=='staff-profile'||Object.keys(body).some(k=>k!=='action'&&k!=='id'))return reply({error:'Operation unavailable.'},403);
 }
 try{const {rows}=await servicePool('request').query('select welmity_request.dispatch($1,$2::jsonb) as result',[proof,JSON.stringify(body)]);return reply(rows[0].result);}catch(e){const code=(e as {code?:string}).code;return code==='42501'?reply({error:'Scoped operation not authorized.'},403):code==='P0002'?reply({error:'Record or session unavailable.'},404):code==='40001'||code==='55P03'||code?.startsWith('23')?reply({error:'Access or record changed. Review again.'},409):code?.startsWith('22')?reply({error:'Invalid request.'},400):reply({error:'Scoped service unavailable.'},503);}
}
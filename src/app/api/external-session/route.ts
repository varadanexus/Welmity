import {after,NextRequest,NextResponse} from 'next/server';
import {randomBytes} from 'node:crypto';
import {adminOrigin,transaction} from '@/lib/admin/db';
import {eligibleEmail,makeOtp,validOtp} from '@/lib/admin/email-otp';
import {partnerCode} from '@/lib/server/messaging';
import {binding,cookie,hash,resolveExternal} from '@/lib/server/external-session';

const random=()=>randomBytes(32).toString('hex');
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex','Vary':'Cookie'}});
const error=(message:string,status=400)=>reply({error:message},status);
export async function POST(r:NextRequest){
 try{
  if(r.headers.get('origin')!==adminOrigin().origin||r.headers.get('content-type')!=='application/json'||Number(r.headers.get('content-length'))>4096)return error('Unavailable.',403);
  const raw=await r.text();if(raw.length>4096)return error('Request too large.');
  const b=JSON.parse(raw),op=b.op,existing=r.cookies.get(cookie)?.value??'';
  if(op==='status'||op==='workspaces'){
   const session=await resolveExternal(existing);
   return reply(op==='status'?{active:!!session}:session??{workspaces:[]});
  }
  const auth=(payload:object)=>transaction(async c=>(await c.query('select welmity_admin.partner_auth($1,$2::jsonb) ok',[op,JSON.stringify(payload)])).rows[0].ok);
  if(op==='issue'){
   const email=String(b.email??'').trim().toLowerCase(),applicant=b.register==='hospital';
   if(!eligibleEmail('live',email,false))return error('Enter a valid work email address.');
   if(b.register&&!applicant)return error('Registration unavailable.');
   if(!applicant&&(typeof b.secret!=='string'||!b.secret.trim()))return error('Enter your individual access key.');
   const ticket=random(),code=makeOtp();
   const send=await auth({email,mode:applicant?'applicant':'representative',secret:hash(String(b.secret??'').trim()),ticket:hash(ticket),proof:hash(ticket+code)});
   if(send)after(async()=>{try{await partnerCode(email,code,applicant)}catch{console.warn('External verification delivery unavailable')}});
   return reply({ticket});
  }
  if(op==='verify'){
   if(!validOtp(b.code)||typeof b.ticket!=='string'||!/^[a-f0-9]{64}$/.test(b.ticket))return error('Enter the six-digit code.');
   const token=random();
   if(!await auth({ticket:hash(b.ticket),proof:hash(b.ticket+b.code),token:hash(token)}))return error('Unable to verify. Check your details and code, or request a new code.');
   const res=reply({verified:true});
   res.cookies.set(cookie,token,{secure:true,httpOnly:true,sameSite:'strict',path:'/',maxAge:28800});return res;
  }
  if(op==='logout'&&existing&&b.binding===binding(existing)){
   await transaction(c=>c.query("select welmity_admin.partner_portal('logout',$1,'{}'::jsonb)",[hash(existing)]));
   const res=reply({});res.cookies.set(cookie,'',{secure:true,httpOnly:true,sameSite:'strict',path:'/',maxAge:0});return res;
  }
  return error('Reload to continue.',403);
 }catch{return error('Sign-in service unavailable. Please try again later.',503)}
}
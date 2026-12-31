import {after,NextRequest,NextResponse} from 'next/server';
import {randomBytes} from 'node:crypto';
import {adminOrigin,transaction} from '@/lib/admin/db';
import {eligibleEmail,makeOtp,validOtp} from '@/lib/admin/email-otp';
import {dummyHash,hashPassword,verifyPassword} from '@/lib/admin/security';
import {meetsPasswordPolicy} from '@/lib/admin/password-policy.mjs';
import {patientNumber,validMobile} from '@/lib/patient-number';
import {accessMail,mailReady} from '@/lib/server/access-mail';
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
  const auth=(action:string,payload:object)=>transaction(async c=>(await c.query('select welmity_admin.external_auth($1,$2::jsonb) ok',[action,JSON.stringify(payload)])).rows[0].ok);
  const token=random(),session={token:hash(token),prior:hash(existing)};
  function signedIn(){
   const res=reply({verified:true});
   res.cookies.set(cookie,token,{secure:true,httpOnly:true,sameSite:'strict',path:'/',...(b.remember===true?{maxAge:28800}:{})});return res;
  }
  const denied=()=>error('Unable to sign in. Check your details or try another sign-in method.');
  const expired=()=>error('Check your code or start again. Codes and verification links expire.');
  const validToken=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
  const limit=(id:string)=>auth('limit',{source:hash(r.headers.get('x-nf-client-connection-ip')||'unknown'),identifier:hash(id)});
  const phone=(v:unknown)=>{
   if(typeof v!=='string'||!(/^(\+|00)[0-9 ().-]{7,30}$/).test(v))return '';
   const n=patientNumber(v);return validMobile(n)?n:'';
  };
  if(op==='password'||op==='issue'){
   const mobile=op==='password'&&b.mobile?phone(b.mobile):'';
   const email=!mobile&&typeof b.email==='string'?b.email.trim().toLowerCase():'';
   if(!mobile&&(!eligibleEmail('live',email,false)||/[<>,;:]/.test(email)))return error('Enter a valid email address or international mobile number.');
   if(!await limit(mobile||email))return error('Too many requests. Wait 15 minutes and try again.',429);
   if(op==='password'){
    if(typeof b.password!=='string'||!b.password||Buffer.byteLength(b.password)>256)return denied();
    const identity=mobile?{mobile}:{email};
    const found=await auth('lookup',identity);
    const valid=await verifyPassword(b.password,found.digest||dummyHash);
    const ok=await auth(valid&&found.digest?'password':'denied',{...identity,...session,digest:found.digest});
    return ok===true?signedIn():denied();
   }
   const purpose=b.purpose;
   if(!['activate','reset','otp','applicant'].includes(purpose)||b.channel!=='email')return error('Select an available email verification method.');
   if(purpose==='activate'&&(typeof b.key!=='string'||!b.key.trim()))return error('Enter your invitation key.');
   if(!await mailReady())return error('Email verification is temporarily unavailable. Please contact WELMITY.',503);
   const ticket=random(),code=makeOtp();
   const send=await auth('issue',{email,purpose,secret:hash(purpose==='activate'?b.key.trim():''),ticket:hash(ticket),proof:hash(ticket+code)});
   if(send===true)after(()=>accessMail(email,purpose,code));
   // Never return account-specific provider acceptance or an address from the database.
   return reply({ticket,masked:email[0]+'•••@'+email.split('@')[1][0]+'•••',expires:600,resend:90});
  }
  if(op==='verify'){
   if(!validOtp(b.code)||!validToken(b.ticket))return expired();
   const permit=random();
   const ok=await auth('verify',{ticket:hash(b.ticket),proof:hash(b.ticket+b.code),permit:hash(permit),...session});
   if(ok?.next)return reply({permit,next:ok.next});
   return ok===true?signedIn():expired();
  }
  if(op==='finish'){
   if(!validToken(b.permit))return expired();
   const permit=hash(b.permit);
   if(typeof b.password!=='string'||Array.from(b.password).length<15||!meetsPasswordPolicy(b.password))return error('Use 15 or more characters, including uppercase, lowercase, a number and a symbol. Maximum 256 UTF-8 bytes.');
   if(b.password!==b.confirm)return error('Passwords do not match.');
   const mobile=phone(b.mobile);
   if(b.mobile&&!mobile)return error('Check your international mobile number.');
   if(!await limit(permit)||!await auth('prepare',{permit}))return expired();
   const digest=await hashPassword(b.password);
   const ok=await auth('finish',{permit,digest,mobile:mobile||null,replacement:hash(random()),...session});
   if(ok?.notify){after(()=>accessMail(ok.notify,'changed'));return reply({reset:true})}
   return ok===true?signedIn():expired();
  }
  if(op==='logout'&&existing&&b.binding===binding(existing)){
   await transaction(c=>c.query("select welmity_admin.partner_portal('logout',$1,'{}'::jsonb)",[hash(existing)]));
   const res=reply({});res.cookies.set(cookie,'',{secure:true,httpOnly:true,sameSite:'strict',path:'/',maxAge:0});return res;
  }
  return error('Reload to continue.',403);
 }catch{return error('Sign-in service unavailable. Please try again later.',503)}
}
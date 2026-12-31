import {cookie,hash,binding as sessionBinding} from '@/lib/server/external-session';
import {NextRequest,NextResponse} from 'next/server';
import {adminOrigin,transaction} from '@/lib/admin/db';
import {eligibleEmail} from '@/lib/admin/email-otp';
import {parseUpload} from '@/lib/admin/confidential-drive';
import {forms,pages} from '@/lib/partner';

const reply=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff'}});
const bad=(error:string,status=400)=>reply({error},status);
function session(v:unknown,token:string){
 const res=reply(v);res.cookies.set(cookie,token,{secure:true,httpOnly:true,sameSite:'strict',path:'/',maxAge:token?28800:0});return res;
}
export async function POST(r:NextRequest){
 try{
  if(r.headers.get('origin')!==adminOrigin().origin||r.headers.get('content-type')!=='application/json'||Number(r.headers.get('content-length'))>740000)return bad('Unavailable.',403);
  const raw=await r.text();if(raw.length>740000)return bad('Request too large.');
  const b=JSON.parse(raw),op=String(b.op),page=String(b.page);
  if(raw.length>18000&&!(op==='submit'&&page==='files'))return bad('Request too large.');
  if(op==='issue'||op==='verify')return bad('Use the external login gateway.',403);
  const token=r.cookies.get(cookie)?.value;
  if(!token)return bad('Sign in required.',401);
  if(!Object.hasOwn(pages,page)&&page!=='registration')return bad('Unknown page.');
  const input:Record<string,unknown>={page,id:b.id,rev:b.rev,membership:b.membership,version:b.version,revision:b.revision,q:String(b.q??'').trim().slice(0,100),offset:b.offset,reference:b.reference,display:String(b.display??'').trim()};
  if(op==='submit'||op==='save'){
   if(!Object.hasOwn(forms,page))return bad('Not editable.');
   const values:Record<string,string>={};
   for(const k of forms[page]){
    const v=String(b.values?.[k]??'').trim();
     const max=['description','message'].includes(k)?2000:['address','website','schedule'].includes(k)?500:['city','state','hospital_type'].includes(k)?100:150;
     if(v.length>max)return bad(`${k.replaceAll('_',' ')}: maximum ${max} characters.`);values[k]=v;
   }
   if(op==='submit'){
    const optional=['branch_name','website','renewal_date','state','hospital_type'];
    if(page==='doctors'){
     optional.push('doctor');if(values.doctor){optional.push('new_doctor_name','professional_email');values.new_doctor_name=values.professional_email=''}
     else if(!eligibleEmail('live',values.professional_email,false))return bad('Enter the doctor’s work email.');
    }
    const missing=forms[page].find(k=>!optional.includes(k)&&!values[k]);if(missing)return bad(`Complete ${missing.replaceAll('_',' ')}.`);
    if(page==='registration'&&values.authority!=='Confirmed')return bad('Confirm your authority.');
    if(['registration','profile'].includes(page)&&!/^[A-Z]{2}$/.test(values.country))return bad('Use a two-letter country code.');
    if(values.website){let url;try{url=new URL(values.website)}catch{return bad('Check website.')};if(url.protocol!=='https:'||url.username||url.password)return bad('Enter an HTTPS website without credentials.')}
    if(page==='files'){
     const file=parseUpload({filename:'submission.pdf',data:b.data,size:b.size,offset:0,sha256:b.digest},()=>{throw Error()});
     if(file.size>524288||file.bytes.length!==file.size||hash(file.bytes)!==file.hash)return bad('Check PDF and size.');
     input.data=b.data;input.digest=file.hash;values.sha256=file.hash;
    }
   }
   input.values=values;
  }
  if(op==='read'){
   input.requestsOffset=b.requestsOffset;
   input.filter=String(b.filter??'').trim().slice(0,100);
   if(['Draft','Submitted','Correction','Approved','Declined'].includes(b.status))input.status=b.status;
   if(typeof b.history==='string'&&/^[a-f0-9-]{36}$/.test(b.history))input.history=b.history;
  }
  const binding=sessionBinding(token);
  if(op!=='resume'&&b.binding!==binding)return bad('Account changed. Reload to continue.',401);
  const data=await transaction(async c=>(await c.query('select welmity_admin.partner_portal($1,$2,$3::jsonb) result',[op,hash(token),JSON.stringify(input)])).rows[0].result);
  if(!data)return bad('Session expired or access changed.',401);
  if(op==='agreement'&&(!data.text||hash(data.text)!==data.digest))return bad('Frozen agreement unavailable.');
  if(op==='file'&&hash(Buffer.from(data.data,'base64'))!==data.digest)return bad('Unavailable version.');
  return ['logout','everywhere'].includes(op)?session({},''):reply({...data,binding});
 }catch{return bad('Unable to complete this request. Check access, revision and submitted details before retrying.',409)}
}
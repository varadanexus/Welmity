import 'server-only';
import {randomUUID} from 'node:crypto';
import {transaction} from '../admin/db';
import {provider,status} from './outbound-provider';
import {service,usage} from './outbound-worker';
import {zeptoConfig} from './zepto-config';

// Same dispatch lock and ledger limits as the transactional worker. Never queue an OTP body.
async function transport(id?:string){
 const p=provider('zepto');if(!p)return null;
 return transaction(async c=>{
  await service(c);
  const ctl=(await c.query(`select * from welmity_admin.om_control where channel='zepto' ${id?'for update':''}`)).rows[0];
  if(!ctl||!status(ctl,p).active)return null;
  const used=await usage(c,'zepto');
  if(used.today>=ctl.daily||used.total>=ctl.credits||Number(used.spent)+p.unit>ctl.budget)return null;
  if(id)await c.query('insert into welmity_admin.external_mail_usage(id,cost) values($1,$2)',[id,p.unit]);
  return p;
 });
}
export async function mailReady(){return !!await transport()}
const actions:Record<string,string>={activate:'account activation',otp:'sign-in',reset:'password reset',applicant:'hospital application'};
export async function accessMail(email:string,purpose:string,code?:string){
 await deliver(email,purpose,code);
}
export async function doctorInvitation(email:string,key:string){return deliver(email,'doctor',key)}
async function deliver(email:string,purpose:string,code?:string){
 try{
  const changed=purpose==='changed',doctor=purpose==='doctor';
  if(doctor?!code||!/^DR-[a-f0-9]{64}$/.test(code):!changed&&(!actions[purpose]||!code||!/^\d{6}$/.test(code)))throw Error();
  const id=randomUUID(),p=await transport(id);if(!p)throw Error();
  const subject=changed?'WELMITY · Password changed':`WELMITY · ${actions[purpose]} code`;
  const html=changed?'<p>Your WELMITY password was reset. All sessions for this account were revoked. If this was not you, contact WELMITY immediately at www.welmity.com/contact.</p>':`<p>Your WELMITY ${actions[purpose]} code is <strong>${code}</strong>.</p><p>It expires in 10 minutes. Never share it, even with WELMITY staff. Ignore unexpected requests.</p>`;
  const invitation=doctor?{subject:'WELMITY · Doctor Connect invitation',html:`<p>Open <a href="https://www.welmity.com/login?portal=doctor">Doctor Connect</a> and select First-time user. Enter this email address and the individual access key below.</p><p><code>${code}</code></p><p>This single-use key expires in 24 hours. Verify your email and registered WhatsApp mobile, then create a password. Never forward this message or share codes. If unexpected, contact WELMITY.</p>`}:{subject,html};
  const result=await p.send({id,channel:'zepto',from:zeptoConfig().from,to:[email],cc:[],bcc:[],files:[],inline:[],...invitation}).catch(()=>({state:'unknown'}));
  await transaction(async c=>{await service(c);await c.query('update welmity_admin.external_mail_usage set result=$2 where id=$1',[id,result.state])});
  if(result.state!=='accepted')throw Error();
  return true;
 }catch{console.warn('External transactional email delivery unconfirmed');return false}
}
import 'server-only';
import {randomBytes} from 'node:crypto';
import type {PoolClient} from 'pg';
import {transaction} from './db';
import {eligibleEmail} from './email-otp';
import {validMobile} from '../patient-number';
import {hash} from '../server/external-session';
import {doctorInvitation} from '../server/access-mail';
import {lifecycle,type Detail} from './doctor-accounts';

export async function manageDoctorAccounts(b:Record<string,unknown>,authorize:(c:PoolClient,write:boolean)=>Promise<void>,fail:(status:number,message:string)=>never){
 const op=typeof b.op==='string'?b.op:'',write=Object.hasOwn(lifecycle,op),id=b.id;
 if(!write&&op!=='list'&&op!=='detail')fail(400,'Unknown account operation.');
 if(op!=='list'&&(typeof id!=='string'||!(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/).test(id)))fail(400,'Select a doctor.');
 if(write&&(b.confirmed!==true||typeof b.stamp!=='string'))fail(400,'Review the current account first.');
 const call=async(c:PoolClient,action:string,payload:object)=>(await c.query('select welmity_admin.doctor_accounts($1,$2::jsonb) result',[action,JSON.stringify(payload)])).rows[0].result;
 const issue=op==='invite'||op==='resend';
 const key=issue?'DR-'+randomBytes(32).toString('hex'):'',digest=hash(key);
 let recipient='';
 const saved=await transaction(async c=>{
  await authorize(c,write);
  if(op==='list')return call(c,op,{q:typeof b.q==='string'?b.q.trim().slice(0,80):'',filter:typeof b.filter==='string'?b.filter:'',offset:typeof b.offset==='number'&&Number.isSafeInteger(b.offset)?Math.min(10000,Math.max(0,b.offset)):0});
  const detail:Detail=await call(c,'detail',{id});
  if(!detail||write&&detail.stamp!==b.stamp)fail(409,'Account changed. Refresh and review.');
  if(!write)return detail;
  if(issue){
   recipient=detail.email||'';
   if(!detail.matched||!eligibleEmail('live',recipient,false)||/[<>,;:]/.test(recipient)||!detail.mobile||!validMobile(detail.mobile)||!/^\+[1-9]\d{7,14}$/.test(detail.mobile)||/^\+120255501\d{2}$/.test(detail.mobile))fail(409,'Review the registered professional email and international mobile in EMS.');
  }
  const result=await call(c,op,{id,confirmed:true,stamp:detail.stamp,...(issue?{email:recipient,mobile:detail.mobile,digest}:{})});
  if(!result)fail(409,'Unavailable transition, conflicting identity or invitation limit. Review the register before retrying.');
  return result;
 });
 if(!issue)return saved;
 const accepted=await doctorInvitation(recipient,key);
 if(accepted)await transaction(async c=>{await authorize(c,true);await call(c,'delivery',{id,digest})});
 return {saved:true,accepted};
}
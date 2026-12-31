import {randomBytes,createHash} from 'node:crypto';
import {hospitalDesk} from './site-operations';
import {eligibleEmail} from './email-otp';
import {whatsappStatus} from '../server/access-whatsapp';
import type {PoolClient} from 'pg';

type Input=Record<string,unknown>;
export async function partnerDesk(c:PoolClient,a:Parameters<typeof hospitalDesk>[1],b:Input,fail:(status:number,message:string)=>never){
 const op=String(b.op);
 if(op==='retentionReview'||op==='retentionApply')return (await c.query('select welmity_admin.support_retention($1) result',[op==='retentionApply'])).rows[0].result;
 const invoke=async(action:string,data:Input)=>(await c.query('select welmity_admin.partner_staff($1,$2::jsonb) result',[action,JSON.stringify(data)])).rows[0].result;
 if(op==='grant'||op==='testGrant'||op==='rotate'){
  const email=String(b.email??'').trim().toLowerCase();
  if(op!=='rotate'&&!eligibleEmail('live',email,false))fail(400,'Use a verified individual work address.');
  const secret=randomBytes(24).toString('base64url');
  const input=op==='testGrant'?{site:b.site,reason:b.reason}:b;
  const r=await invoke(op,{...input,email,secret:createHash('sha256').update(secret).digest('hex')});
  return r.created?{key:secret}:r;
 }
 if(op==='detail'||op==='decide'){
  const detail=await invoke('detail',{id:b.id});
  const {area,payload,rev,state}=detail.item;
  if(area==='registration'&&state==='Submitted'){
   const intake=(action:string)=>hospitalDesk(c,a,{page:'hospitals',op:action,rows:[payload],data:payload,distinct:b.distinct===true},fail);
   if(op==='detail')return {...detail,preview:(await intake('preview') as Input).rows};
   if(b.state==='Approved'){
    if(rev!==b.rev)fail(409,'Reload the application.');
    const preview=(await intake('preview') as {rows:Input[]}).rows[0];
    const site=preview.resume||(await intake('create') as Input).slug;
    return invoke(op,{...b,site});
   }
  }
  if(op==='detail')return detail;
 }
 if(op==='queue')return {...await invoke(op,b),waProvider:await whatsappStatus()};
 return invoke(op,b);
}
import {randomBytes,createHash} from 'node:crypto';
import {hospitalDesk} from './site-operations';
import {changeHospital} from './hospitals';
import {validate} from '../institution';
import {eligibleEmail} from './email-otp';
import {whatsappStatus} from '../server/access-whatsapp';
import type {PoolClient} from 'pg';

type Input=Record<string,unknown>;
export async function partnerDesk(c:PoolClient,a:Parameters<typeof hospitalDesk>[1],b:Input,fail:(status:number,message:string)=>never){
 const op=String(b.op);
 const institution=async()=>(await c.query('select welmity_admin.institution(null,$1,$2::jsonb) result',[op,JSON.stringify(b)])).rows[0].result;
 if(op==='requests'){
  const r=await institution();
  return {...r,rows:r.rows.slice(0,25),tickets:r.tickets?.slice(0,12),hasNext:r.tickets?.length>12};
 }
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
  if(op==='decide'){
   if(b.rev!==rev||state!=='Submitted')fail(409,'Request changed. Reopen the latest revision before deciding.');
   if(detail.test&&(b.state==='Approved'||area==='doctors'&&(!payload.ems_link||!['Correction','Declined'].includes(String(b.state)))))fail(403,'Practice decisions cannot approve or activate a record.');
   if(detail.stale&&b.state==='Approved')fail(409,'The register changed. Review the latest record before approval.');
  }
  if(op==='decide'&&area.startsWith('Hospital:')){
   const section=area.slice(9),site=detail.item.site;
   const r=await institution();
   if(b.state==='Approved'&&!r.practice){
    const problem=validate(section,payload,true);if(problem)fail(400,problem);
    const {version,revision}=r.core;
    const apply=(action:string,data:Input)=>hospitalDesk(c,a,{site,page:'hospitals',op:action,version,revision,data},fail);
    if(section==='profile')await apply('general',payload);
    if(['capacity','international'].includes(section))await apply(section,payload);
    if(section==='clinical'){
     const rows=[...r.items],index=Number(payload.ref)-1;
     if(payload.ref){if(!rows[index])fail(409,'Refresh the department.');rows.splice(index,1,...(payload.action==='Discontinue'?[]:[payload]))}
     else if(payload.action==='Discontinue')fail(400,'Select an existing department.');else rows.push(payload);
     await apply('clinical',{value:rows});
    }
    if(section==='credentials'){
     const prior=r.items.find((x:Input)=>x.ref===payload.ref);
     if(payload.ref&&!prior)fail(409,'Refresh credential.');
     const changed=await changeHospital(c,a,'hospital-credentials',{...payload,hospital_slug:site,reminder_days:30,evidence_ref:`Partner Connect ${detail.item.id} R${rev}`,edit:!!prior,id:prior?.ref,version:prior?.version});
     if('error' in changed)fail(changed.status,changed.error!);
    }
    if(section==='legal'&&!payload.ref)await apply('relationship',{...payload,kind:'legal_entity'});
    if(section==='representatives'){
     const prior=r.items.find((x:Input)=>x.ref===payload.ref);
     if(payload.ref&&!prior)fail(409,'Refresh contact.');
     if(payload.activity==='Inactive')await apply('unlink',{contact:payload.ref});
     else if(!prior)await apply('contact',{...payload,contact_name:payload.name,newContact:true,attested:b.distinct===true});
    }
   }
   return {done:true};
  }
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
  if(op==='detail'){
   if(detail.item.site){
    const hospital=(await c.query(`select name,branch_name,'WLM-HSP-'||lpad(hospital_number::text,greatest(6,length(hospital_number::text)),'0') reference from welmity_admin.hospital_master where slug=$1`,[detail.item.site])).rows[0];
    if(hospital)return {...detail,item:{...detail.item,hospitalName:hospital.name,branch_name:hospital.branch_name,hospital_reference:hospital.reference}};
   }
   return detail;
  }
 }
 if(op==='queue')return {...await invoke(op,b),waProvider:await whatsappStatus()};
 return invoke(op,b);
}
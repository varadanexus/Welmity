import {servicePool} from '../admin/runtime-profile';

// Scheduler-only credential. Never fall back to a human session or the admin pool.
export function campaignReceiptWorker(){
 const raw=process.env.WELMITY_CAMPAIGN_WORKER_DATABASE_URL;
 if(!raw)return undefined;
 const client=servicePool('worker');
 return {
  recover:()=>client.query('select welmity_admin.wa_worker_recover_one()'),
  settle:(job:string,lease:string,request:string,result:{messageSid:string;status:string}|null)=>client.query('select welmity_admin.wa_worker_receipt($1,$2,$3,$4,$5)',[job,lease,request,result?.messageSid??null,result?.status??null])
 };
}
import {NextResponse} from 'next/server';
import {adminOrigin,transaction} from '../../../lib/admin/db';
import {sandboxOwner} from '../../../lib/admin/amity-sandbox-auth';
import {validateLead} from '../../../lib/amity-lead';
export const runtime='nodejs';export const dynamic='force-dynamic';
const reply=(v:object,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex','Vary':'Cookie'}});
export async function POST(request:Request){
 try{
  if(process.env.NODE_ENV!=='development'||process.env.AMITY_MANAGED_POLICY!=='true')return reply({error:'Test capture disabled.'},404);
  if(request.headers.get('origin')!==adminOrigin().origin||!await sandboxOwner(request))return reply({error:'Sign in as the owner on the same local origin to submit a fictional test enquiry.'},403);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return reply({error:'JSON required.'},415);
  const raw=await request.text();if(raw.length>2000)return reply({error:'Request too large.'},413);
  let value:unknown;try{value=JSON.parse(raw)}catch{return reply({error:'Invalid request.'},400)}
  const p=validateLead(value);if(!p)return reply({error:'Use the fictional test details shown in the form and confirm test consent.'},400);
  const result=await transaction(async c=>{
   await c.query('select pg_advisory_xact_lock(784392629)');
   const existing=(await c.query('select reference from welmity_admin.amity_test_leads where request_id=$1',[p.requestId])).rows[0];if(existing)return existing.reference as string;
   const count=Number((await c.query('select count(*) as n from welmity_admin.amity_test_leads')).rows[0].n);if(count>=100)return null;
   const reference='AMITY-TEST-'+p.requestId.toUpperCase();
   await c.query('insert into welmity_admin.amity_test_leads(request_id,reference,name,country,method,contact,relationship,language,source,consent_version) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[p.requestId,reference,p.name,p.country,p.method,p.contact,p.relationship,p.language,p.source,'test-v1']);
   return reference;
  });
  return result?reply({reference:result}):reply({error:'Test register is full (100 records). No new enquiry saved.'},429);
 }catch{return reply({error:'Test enquiry service unavailable. No confirmation was issued. You may retry the same request.'},503);}
}

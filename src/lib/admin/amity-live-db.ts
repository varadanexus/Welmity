import type {WebsiteRequest} from '../website-request';
import {consentVersion} from '../amity-live';
import type {PoolClient} from 'pg';
import {transaction} from './db';
import {transitions,type LiveEvent,type LiveSource,type LiveFlag,type LiveFlags,type LiveEnquiry,type LiveStage,type LiveEventRow} from '../amity-live';
const fields='live_activity_enabled as activity,live_enquiries_enabled as enquiries,live_sandbox_enabled as sandbox,live_enterprise_edit_enabled as enterprise,live_feature_revision as revision,public_enabled as master';
const columns:Record<LiveFlag,string>={activity:'live_activity_enabled',enquiries:'live_enquiries_enabled',sandbox:'live_sandbox_enabled',enterprise:'live_enterprise_edit_enabled'};
export async function getLiveFlags(c:PoolClient):Promise<LiveFlags|null>{const {rows}=await c.query<LiveFlags>(`select ${fields} from welmity_admin.amity_policy where id=1`);return rows[0]??null;}
export async function readLiveFlags(){try{return await transaction(getLiveFlags);}catch{return null;}}
export async function liveLock(c:PoolClient){await c.query('select pg_advisory_xact_lock(784392621)');}
export async function updateLiveFlag(c:PoolClient,p:{flag:LiveFlag;enabled:boolean;revision:number}){await liveLock(c);const {rows}=await c.query<LiveFlags>(`update welmity_admin.amity_policy set ${columns[p.flag]}=$1,live_feature_revision=live_feature_revision+1 where id=1 and live_feature_revision=$2 returning ${fields}`,[p.enabled,p.revision]);return rows[0]??null;}
export async function enterpriseEditable(c:PoolClient){if(process.env.AMITY_MANAGED_POLICY!=='true')return false;if(process.env.NODE_ENV==='development')return true;if(process.env.NODE_ENV!=='production')return false;return (await getLiveFlags(c))?.enterprise===true;}
async function increment(c:PoolClient,source:LiveSource,event:LiveEvent|'enquiry_saved'){
 await c.query(`insert into welmity_admin.amity_live_events as d(day,source,event,count) values((now() at time zone 'Asia/Kolkata')::date,$1,$2,1) on conflict(day,source,event) do update set count=d.count+1 where d.count<1000`,[source,event]);
}
export async function recordLiveEvent(p:{source:LiveSource;event:LiveEvent}){
 try{await transaction(async c=>{await c.query("set local statement_timeout='1500ms'");await c.query("set local lock_timeout='500ms'");await liveLock(c);const flags=await getLiveFlags(c);if(!flags?.activity||p.source==='chat'&&!flags.master||p.source==='contact'&&!flags.enquiries)return;await increment(c,p.source,p.event);});}catch{/* best effort; no event content logged */}
}
// Expired enquiries are not returned by list. Prune on intake or owner request, not a promised scheduled purge.
export async function purgeLiveEnquiries(c:PoolClient){const r=await c.query('delete from welmity_admin.amity_live_enquiries where expires_at<=now()');await c.query("delete from welmity_admin.amity_live_events where day<(now() at time zone 'Asia/Kolkata')::date-30");await c.query("delete from welmity_admin.amity_live_intake_budget where day<(now() at time zone 'Asia/Kolkata')::date-2");return r.rowCount??0;}
export async function createLiveEnquiry(c:PoolClient,p:LiveEnquiry,website?:WebsiteRequest):Promise<{reference:string}|{reason:'disabled'|'limit'|'conflict'}>{
 await liveLock(c);const flags=await getLiveFlags(c);if(!flags?.enquiries||p.source==='chat'&&!flags.master)return {reason:'disabled'};
 await purgeLiveEnquiries(c);
 const details=website?JSON.stringify({service:website.service,category:website.category,department:website.department,page:website.page,phone:website.phone,email:website.email,relationship:website.relationship,consentVersion:website.consentVersion,preferences:website.preferences}):null;
 const existing=(await c.query('select nullif(to_jsonb(e)->\'website_details\',\'null\'::jsonb) is not distinct from $2::jsonb as same,coalesce(public_reference,reference::text) as reference,name,country,method,contact,language,relationship,source,consent_version from welmity_admin.amity_live_enquiries e where request_id=$1',[p.requestId,details])).rows[0];
 if(existing){return existing.same&&existing.name===p.name&&existing.country===p.country&&existing.method===p.method&&existing.contact===p.contact&&existing.language===p.language&&existing.relationship===p.relationship&&existing.source===p.source&&existing.consent_version===(website?.consentVersion??p.consentVersion)?{reference:existing.reference}:{reason:'conflict'};}
 const n=(await c.query("select count(*)::int as n from welmity_admin.amity_live_enquiries where contact=$1 and created_at>now()-interval '24 hours'",[p.contact])).rows[0].n as number;if(n>=3)return {reason:'limit'};
 const reserved=await c.query(`insert into welmity_admin.amity_live_intake_budget as b(day,count) values((now() at time zone 'Asia/Kolkata')::date,1) on conflict(day) do update set count=b.count+1 where b.count<50 returning count`);if(!reserved.rowCount)return {reason:'limit'};
 const {rows}=await c.query<{reference:string}>(`insert into welmity_admin.amity_live_enquiries(request_id,name,country,method,contact,language,relationship,source,consent_version${website?',website_details':''}) values($1,$2,$3,$4,$5,$6,$7,$8,$9${website?',$10::jsonb':''}) returning coalesce(public_reference,reference::text) as reference`,[p.requestId,p.name,p.country,p.method,p.contact,p.language,p.relationship,p.source,website?.consentVersion??p.consentVersion,...(website?[details]:[])]);
 if(flags.activity)await increment(c,p.source,'enquiry_saved');return rows[0];
}
export async function listLiveActivity(c:PoolClient){const flags=await getLiveFlags(c);const {rows}=await c.query<LiveEventRow>(`select day::text,source,event,count from welmity_admin.amity_live_events where day between (now() at time zone 'Asia/Kolkata')::date-6 and (now() at time zone 'Asia/Kolkata')::date order by day desc,source,event`);return {flags,rows};}
export async function listLiveEnquiries(c:PoolClient){const flags=await getLiveFlags(c);const {rows}=await c.query(`select to_jsonb(e)->'website_details' as website_details,reference,public_reference,name,country,method,contact,language,relationship,source,consent_version,created_at,expires_at,status,followup_on::text,revision from welmity_admin.amity_live_enquiries e where expires_at>now() order by created_at desc limit 100`);const counts=(await c.query(`select count(*)::int as total,count(*) filter(where status='new')::int as new,count(*) filter(where status='contacted')::int as contacted,count(*) filter(where status='qualified')::int as qualified,count(*) filter(where status='closed')::int as closed,count(*) filter(where status<>'closed' and followup_on<(now() at time zone 'Asia/Kolkata')::date)::int as overdue from welmity_admin.amity_live_enquiries where expires_at>now()`)).rows[0];return {flags,rows,counts};}
export async function editLiveEnquiry(c:PoolClient,p:{reference:string;revision:number;status:LiveStage;followupOn:string|null}){
 const row=(await c.query<{status:LiveStage;revision:number}>('select status,revision from welmity_admin.amity_live_enquiries where reference=$1 and expires_at>now() for update',[p.reference])).rows[0];if(!row||row.revision!==p.revision||!transitions[row.status].includes(p.status))return false;
 return (await c.query(`update welmity_admin.amity_live_enquiries set status=$2,
 follow_at=case when followup_on is not distinct from $3::date then follow_at end,
 followup_on=$3::date,revision=revision+1,updated_at=now() where reference=$1 and revision=$4 and archived_at is null`,[p.reference,p.status,p.followupOn,p.revision])).rowCount===1;
}

export async function createWebsiteEnquiry(c:PoolClient,r:WebsiteRequest){
 const preferred=r.preferences['Preferred contact method']?.[0];
 const email=preferred==='Email'||!r.phone;
 // Keep the contact-directory projection minimal. A WhatsApp preference is not campaign consent.
 return createLiveEnquiry(c,{requestId:r.requestId,name:r.name,country:r.country,language:r.language||'Other',
  source:'contact',relationship:r.relationship==='self'?'self':r.relationship==='other'?'other':'family',
  method:email?'email':'phone',contact:email?r.email:r.phone,consent:true,consentVersion},r);
}

import type {PoolClient} from 'pg';
import {hashPassword} from './security';
import {meetsPasswordPolicy,passwordHelp} from './password-policy.mjs';
export const portalKinds=['patient','hospital','referral'] as const;
export type PortalKind=typeof portalKinds[number];
export function isPortalKind(v:unknown):v is PortalKind{return typeof v==='string'&&portalKinds.some(k=>k===v)}
export function isTestUsername(v:unknown):v is string{return typeof v==='string'&&/^test-[a-z0-9-]{3,40}$/.test(v)}
// Reserved fictional test identifiers; no actual contact data is accepted in this preview.
export const isTestEmail=(v:unknown):v is string=>typeof v==='string'&&/^test-[a-z0-9-]{3,40}@example\.com$/.test(v);
export const isTestMobile=(v:unknown):v is string=>typeof v==='string'&&/^\+120255501[0-9]{2}$/.test(v);
export const normalizeIdentifier=(v:unknown)=>typeof v==='string'?v.trim().toLowerCase():'';
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const reject=(status:number,error:string)=>({status,error});
export async function listTestPortals(c:PoolClient){
 const {rows}=await c.query(`select a.id,a.username,a.email,a.mobile,a.display_name,a.kind,a.active,a.version,coalesce(a.case_id,a.referral_id) as assignment_id,coalesce(k.test_code,r.test_code) as assignment_code from welmity_admin.portal_test_accounts a left join welmity_admin.ops_cases k on k.id=a.case_id left join welmity_admin.ops_referrals r on r.id=a.referral_id order by a.username limit 500`);
 const {rows:roles}=await c.query(`select id,test_code as name,'case' as kind from welmity_admin.ops_cases where status<>'archived' union all select id,test_code as name,'referral' as kind from welmity_admin.ops_referrals where status<>'archived' order by name limit 1000`);
 return {rows,roles};
}
export async function saveTestPortal(c:PoolClient,actor:{id:string;is_owner:boolean},b:Record<string,unknown>){
 if(!actor.is_owner)return reject(403,'Only the owner manages test portal access.');
 if(b.synthetic!==true||!isTestUsername(b.username)||!isPortalKind(b.kind)||!uuid(b.assignment_id)||typeof b.active!=='boolean')return reject(400,'Choose a test username, role and synthetic assignment.');
 const email=normalizeIdentifier(b.email),mobile=normalizeIdentifier(b.mobile);
 const displayName=typeof b.display_name==='string'?b.display_name.trim():'';
 if((email&&!isTestEmail(email))||(mobile&&!isTestMobile(mobile))||(displayName&&!/^Test [A-Za-z0-9 -]{1,70}$/.test(displayName)))return reject(400,'Use a synthetic name, test-…@example.com and a reserved +12025550100–0199 number.');
 const edit=b.edit===true,p=b.password??'';
 if(typeof p!=='string'||(!edit||p!=='')&&!meetsPasswordPolicy(p))return reject(400,'Choose a unique test password. '+passwordHelp);
 const referral=b.kind==='referral',table=referral?'ops_referrals':'ops_cases';
 if(!(await c.query(`select 1 from welmity_admin.${table} where id=$1 and status<>'archived'`,[b.assignment_id])).rowCount)return reject(400,'Select an existing synthetic record.');
 const ph=p?await hashPassword(p):null;
 const args=[b.username,b.kind,referral?null:b.assignment_id,referral?b.assignment_id:null,b.active,ph,actor.id,email||null,mobile||null,displayName];
 let id:string;
 if(edit){if(!uuid(b.id)||typeof b.version!=='number'||!Number.isSafeInteger(b.version)||b.version<1)return reject(400,'Invalid record version.');
 const r=await c.query(`update welmity_admin.portal_test_accounts set username=$1,kind=$2,case_id=$3,referral_id=$4,active=$5,password_hash=coalesce($6,password_hash),updated_by=$7,email=$8,mobile=$9,display_name=$10,updated_at=now(),version=version+1 where id=$11 and version=$12 returning id`,[...args,b.id,b.version]);if(!r.rowCount)return reject(409,'Record changed. Refresh first.');id=b.id;
 await c.query('delete from welmity_admin.portal_test_sessions where account_id=$1',[id]);
 await c.query('delete from welmity_admin.portal_test_otp where account_id=$1',[id]);
 }else{id=(await c.query(`insert into welmity_admin.portal_test_accounts(username,kind,case_id,referral_id,active,password_hash,updated_by,email,mobile,display_name) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,args)).rows[0].id;}
 return {status:200,action:'test_portal_account_saved',target:id};
}
// Scope is derived from the current active account and session, never from a client-supplied record ID.
export async function readTestPortal(c:PoolClient,hash:string){
 const {rows}=await c.query(`select a.username,a.kind,case when a.kind='referral' then r.test_code else k.test_code end as reference,case when a.kind='referral' then r.status else k.status end as status,case when a.kind='referral' then r.follow_up_on else k.follow_up_on end as follow_up_on from welmity_admin.portal_test_sessions s join welmity_admin.portal_test_accounts a on a.id=s.account_id left join welmity_admin.ops_cases k on k.id=a.case_id and k.status<>'archived' left join welmity_admin.ops_referrals r on r.id=a.referral_id and r.status<>'archived' where s.token_hash=$1 and s.expires_at>now() and a.active`,[hash]);
 return rows[0]??null;
}

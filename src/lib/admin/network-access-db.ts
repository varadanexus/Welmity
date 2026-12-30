import type {PoolClient} from 'pg';
import {emsPolicy} from './ems-access-db';
import {emsOptions,registerDependencies} from './ems-access';

// Server-only building blocks for the existing authenticated EMS transaction.
// No role defaults, session creation, public route or portal authority here.
const pages = {
 hospitals:'hospital_master', 'hospital-credentials':'hospital_credentials', 'hospital-commercial':'hospital_commercial',
 doctors:'doctor_master', 'doctor-credentials':'doctor_credentials', 'doctor-affiliations':'doctor_affiliations',
 'doctor-schedules':'doctor_schedules', 'doctor-commercial':'doctor_commercial',
} as const;
type Page = keyof typeof pages;
type Actor = Parameters<typeof emsPolicy>[1];

export async function networkAccess(c:PoolClient,actor:Actor){
 const policy=await emsPolicy(c,actor);
 function allows(page:Page,action:string,id?:string){
  if(actor.qa_account||actor.must_change_password||!Object.hasOwn(pages,page)||!emsOptions(page).includes(action))return false;
  if(action==='create'?id!==undefined:!id)return false;
  if(!policy.allows(page,'read',id)||!policy.allows(page,action,id))return false;
  return actor.is_owner||(registerDependencies(`${page}.${action}`)??[]).every(key=>
   key.endsWith('.selected')||actor.permissions.includes(key)&&(!key.endsWith('.financial')||policy.allows(page,'financial',id)));
 }
 // Parent labels are a technical child-page projection only. No terms, counts,
 // credentials, unrestricted inventory or implicit parent navigation grant.
 async function labels(page:Page,parent:'doctors'|'hospitals',after='',take=25){
  const linked=parent==='doctors'?page.startsWith('doctor-'):parent==='hospitals'&&(page.startsWith('hospital-')||page==='doctor-affiliations');
  if(!linked||!Object.hasOwn(pages,page)||actor.qa_account||actor.must_change_password||!policy.allows(page,'read'))return [];
  const ids=policy.ids(page);
  const size=Number.isInteger(take)?Math.min(60,Math.max(1,take)):25;
  const field=parent==='doctors'?'doctor_slug':'hospital_slug';
  const create=allows(page,'create');
  if(!create&&ids?.length===0)return [];
  const ceiling=policy.lookupCeiling(parent);
  if(ceiling?.length===0)return [];
  const sql=`select p.slug as id,p.name from welmity_admin.${pages[parent]} p where p.slug>$1 and ($5::text[] is null or p.slug=any($5::text[]))
   and ($2::boolean or exists(select from welmity_admin.${pages[page]} child where child.${field}=p.slug
    and ($3::uuid[] is null or child.id=any($3::uuid[])))) order by p.slug limit $4`;
  return (await c.query<{id:string;name:string}>(sql,[after,create,ids,size,ceiling])).rows;
 }
 async function override(input:{id:string;version:number;revision:string;department:string;evidence:string;reason:string}){
  if(!allows('doctor-affiliations','verify',input.id)||(!actor.is_owner&&!actor.permissions.includes('doctor-affiliations.selected')))
   throw new Error('Affiliation review denied.');
  const result=await c.query<{revision:string}>(`select welmity_admin.network_override($1,$2,$3,$4,$5,$6)::text revision`,
   [input.id,input.version,input.revision,input.department,input.evidence,input.reason]);
  return result.rows[0].revision;
 }
 return {allows,labels,override,ids:policy.ids,lookupCeiling:policy.lookupCeiling,can:policy.allows,project:policy.project};
}
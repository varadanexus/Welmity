import {classified} from './lead-classification';
import type {PoolClient} from 'pg';
import type {DirectoryScope,DirectoryRow,DirectoryCounts,DirectoryDraft} from './contact-directory';
// Separate projection: neither the search predicate nor pagination can observe hidden fields.
export async function businessLabels(c:PoolClient,query:string,offset:number,ids:string[]|null){
 const {rows}=await c.query(`with matches as (select name,organization from welmity_admin.directory_business_contacts where ($3::text[] is null or id::text=any($3)) and category='business' and status='active' and expires_at>statement_timestamp() and strpos(lower(concat_ws(' ',name,organization)),lower($1))>0),
 page as (select name,organization from matches order by lower(name),name,organization limit 50 offset $2)
 select (select count(*)::int from matches) total,coalesce((select jsonb_agg(to_jsonb(page) order by lower(name),name,organization) from page),'[]'::jsonb) labels`,[query,offset,ids]);
 return {total:rows[0].total,labels:rows[0].labels,rows:[],counts:null};
}
// Read-through source projection. Standalone business records are separate; never copy AMITY data.
// Only the explicitly selected contact fields enter the response; no commercial terms, credentials, security numbers or test records.
const projection=`with directory as (
 select 'amity:'||reference::text as key,'enquiry'::text as category,'amity'::text as source,coalesce(op->>'full_name',name) name,
 coalesce(op->>'organization_name',to_jsonb(e)#>>'{manual_details,organization}',intake#>>'{preferences,Organisation name,0}') as organization,
 concat_ws(', ',nullif(coalesce(op->>'city',to_jsonb(e)#>>'{manual_details,city}',intake#>>'{preferences,City,0}'),''),coalesce(op->>'country',country)) as location,
 nullif(coalesce(op->>'email',to_jsonb(e)#>>'{manual_details,email}',nullif(intake->>'email',''),case when method='email' then contact end),'') as email,
 nullif(coalesce(op->>'mobile',to_jsonb(e)#>>'{manual_details,mobile}',nullif(intake->>'phone',''),case when method in ('phone','whatsapp') then contact end),'') as phone,
 coalesce(op->>'website',intake#>>'{preferences,Official website,0}') as website,coalesce(op->>'preferred_contact_method',method) method,
 case when e.source='manual' or op ?| array['mobile','email','preferred_contact_method'] then null else consent_version end as consent,status,
 coalesce(public_reference,reference::text) as reference,case when pc.enquiry is null then expires_at::text else pc.remove_at::text end as expires,updated_at::text as updated,${classified('op','pc.enquiry')} lead_group
 from welmity_admin.amity_live_enquiries e left join (select enquiry,remove_at from welmity_admin.patient_coordination_cases) pc on pc.enquiry=e.reference
 cross join lateral (select case when expires_at>now() then to_jsonb(e)->'operational_details' end op,case when expires_at>now() then e.website_details end intake) edits where $1::boolean and e.archived_at is null and e.expires_at>now() and (pc.remove_at is null or pc.remove_at>now())
 union all
 select 'hospital:'||slug,'hospital','hospital-master',name,null,city,null,null,website,null,null,onboarding,slug,null,updated_at::text,null::text
 from welmity_admin.hospital_master where $1::boolean and onboarding<>'suspended'
 union all
 select 'hospital-business:'||b.id::text,'hospital','hospital-business',coalesce(nullif(trim(b.contact_name),''),h.name),h.name,h.city,
 nullif(trim(b.contact_email),''),nullif(trim(b.contact_phone),''),null,null,null,b.status,b.id::text,null,b.updated_at::text,null::text
 from welmity_admin.hospital_commercial b join welmity_admin.hospital_master h on h.slug=b.hospital_slug
 where $1::boolean and b.kind='Business contact' and b.status='active' and h.onboarding<>'suspended' and (b.starts_on is null or b.starts_on<=(now() at time zone 'Asia/Kolkata')::date) and (b.expires_on is null or b.expires_on>=(now() at time zone 'Asia/Kolkata')::date)
 and (nullif(trim(b.contact_email),'') is not null or nullif(trim(b.contact_phone),'') is not null)
 union all
 select 'doctor:'||slug,'doctor','doctor-master',name,null,city,null,null,website,null,null,onboarding,slug,null,updated_at::text,null::text
 from welmity_admin.doctor_master where $1::boolean and onboarding<>'suspended'
 union all
 select 'staff:'||id::text,'staff','staff-account',display_name,
 nullif(concat_ws(' · ',nullif(pro->>'designation',''),nullif(pro->>'department','')),''),null,
 coalesce(nullif(pro->>'work_email',''),email),coalesce(nullif(pro->>'business_mobile',''),nullif(pro->>'office_phone','')),null,null,null,'active',id::text,null,null,null::text
 from welmity_admin.users u left join lateral (
   select case when $1::boolean and u.id=welmity_admin.site_actor() and u.email='admin@varadanexus.com' then welmity_admin.owner_profile_v1() end pro
 ) profile on true where $1::boolean and active
 union all
 select 'standalone:'||id::text,category,'standalone',name,nullif(organization,''),nullif(location,''),nullif(email,''),nullif(phone,''),null,nullif(method,'none'),permission,status,id::text,expires_at::text,updated_at::text,null::text
 from welmity_admin.directory_business_contacts where expires_at>now() and ($1::boolean or current_setting('welmity.ems_contacts',true)::jsonb ? id::text or current_setting('welmity.ems_contacts',true)='null')
), normalized as (
 select *,case when trim(email) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then lower(trim(email)) end as email_key,
 case when regexp_replace(trim(phone),'[() .-]','','g') ~ '^[+][1-9][0-9]{6,14}$' then regexp_replace(trim(phone),'[() .-]','','g') end as phone_key from directory
), candidates as (
 select *,(status<>'archived' and ((email_key is not null and count(*) filter(where status<>'archived') over(partition by email_key)>1) or (phone_key is not null and count(*) filter(where status<>'archived') over(partition by phone_key)>1))) as duplicate from normalized
)`;
export async function listContactDirectory(c:PoolClient,scope:DirectoryScope,owner:boolean,query='',offset=0,ids:string[]|null=[]){
 await c.query("select set_config('welmity.ems_contacts',$1,true)",[JSON.stringify(ids)]);if(scope==='overview'||scope==='settings'){
  const {rows}=await c.query<DirectoryCounts>(projection+` select count(*) filter(where status<>'archived')::int as total,count(*) filter(where category='enquiry')::int as enquiry,count(*) filter(where category='hospital')::int as hospital,count(*) filter(where category='doctor')::int as doctor,count(*) filter(where category='staff')::int as staff,count(*) filter(where category='referral' and status='active')::int as referral,count(*) filter(where category='business' and status='active')::int as business,count(*) filter(where status<>'archived' and (email_key is not null or phone_key is not null))::int as reachable,count(*) filter(where duplicate)::int as duplicates,count(*) filter(where category='enquiry' and status<>'closed')::int as callback,count(*) filter(where source='standalone' and consent='opt_out' and status='active')::int as optouts,count(*) filter(where source='standalone' and status='archived')::int as archived from candidates`,[owner]);
  return {counts:rows[0],rows:[],total:0};
 }
 const {rows}=await c.query<{total:number;rows:DirectoryRow[]}>(projection+`, filtered as (
 select d.key,d.category,d.lead_group,d.source,d.name,d.organization,d.location,d.email,d.phone,d.website,d.method,d.consent,d.status,d.reference,d.expires,d.updated,d.duplicate,s.revision,s.permission_at::text,s.permission_source
 from candidates d left join welmity_admin.directory_business_contacts s on d.key='standalone:'||s.id::text
 where (($2='archived' and d.source='standalone' and d.status='archived') or (d.status<>'archived' and ($2='all' or d.category=$2 or ($2='duplicates' and d.duplicate) or ($2='preferences' and (d.email is not null or d.phone is not null)))))
 and ($3='' or strpos(lower(concat_ws(' ',d.name,d.organization,d.location,d.email,d.phone,d.reference,d.source,d.status)),lower($3))>0)
 ), page as (select * from filtered order by lower(name),key limit 50 offset $4)
 select (select count(*)::int from filtered) as total,coalesce((select jsonb_agg(to_jsonb(page) order by lower(name),key) from page),'[]'::jsonb) as rows`,[owner,scope,query,offset]);
 return {counts:null,total:rows[0].total,rows:rows[0].rows};
}
// All writes use the existing authenticated admin API transaction. No provider calls.
export async function saveBusinessContact(c:PoolClient,d:DirectoryDraft){
 const values=[d.id,d.category,d.name,d.organization,d.location,d.email,d.phone,d.method,d.permission,d.permissionSource];
 if(d.revision===null){const r=await c.query(`insert into welmity_admin.directory_business_contacts(id,category,name,organization,location,email,phone,method,permission,permission_source,permission_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,case when $9='coordination' then now() else null end) on conflict(id) do nothing`,values);return r.rowCount===1;}
 const r=await c.query(`update welmity_admin.directory_business_contacts set category=$2,name=$3,organization=$4,location=$5,email=$6,phone=$7,method=$8,permission=$9,permission_source=$10,permission_at=case when $9='coordination' then now() else null end,revision=revision+1,updated_at=now() where id=$1 and revision=$11 and status='active' and expires_at>now()`,[...values,d.revision]);return r.rowCount===1;
}
export async function archiveBusinessContact(c:PoolClient,id:string,revision:number){const r=await c.query(`update welmity_admin.directory_business_contacts set status='archived',method='none',permission='opt_out',permission_source='none',permission_at=null,revision=revision+1,updated_at=now(),expires_at=least(expires_at,now()+interval '30 days') where id=$1 and revision=$2 and status='active' and expires_at>now()`,[id,revision]);return r.rowCount===1;}
export async function eraseBusinessContact(c:PoolClient,id:string,revision:number){const r=await c.query('delete from welmity_admin.directory_business_contacts where id=$1 and revision=$2',[id,revision]);return r.rowCount===1;}
export async function purgeBusinessContacts(c:PoolClient){return (await c.query('delete from welmity_admin.directory_business_contacts where expires_at<=now()')).rowCount??0;}
export async function businessContactHistory(c:PoolClient,id:string){const {rows}=await c.query(`select a.action,a.created_at::text from welmity_admin.audit a where a.module='directory-business' and a.target=$1::text and exists(select 1 from welmity_admin.directory_business_contacts d where d.id=($1::text)::uuid and d.expires_at>now()) order by a.created_at desc limit 100`,[id]);return rows;}

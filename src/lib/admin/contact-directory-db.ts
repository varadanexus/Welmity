import type {PoolClient} from 'pg';
import type {DirectoryScope,DirectoryRow,DirectoryCounts} from './contact-directory';
// Read-through projection only. Never copy callback details into a new directory table.
// Only the explicitly selected contact fields enter the response; no commercial terms, credentials, security numbers or test records.
const projection=`with directory as (
 select 'amity:'||reference::text as key,'enquiry'::text as category,'amity'::text as source,name,
 null::text as organization,country as location,case when method='email' then contact end as email,
 case when method in ('phone','whatsapp') then contact end as phone,null::text as website,method,consent_version as consent,status,
 coalesce(public_reference,reference::text) as reference,expires_at::text as expires,updated_at::text as updated
 from welmity_admin.amity_live_enquiries where expires_at>now()
 union all
 select 'hospital:'||slug,'hospital','hospital-master',name,null,city,null,null,website,null,null,onboarding,slug,null,updated_at::text
 from welmity_admin.hospital_master where onboarding<>'suspended'
 union all
 select 'hospital-business:'||b.id::text,'hospital','hospital-business',coalesce(nullif(trim(b.contact_name),''),h.name),h.name,h.city,
 nullif(trim(b.contact_email),''),nullif(trim(b.contact_phone),''),null,null,null,b.status,b.id::text,null,b.updated_at::text
 from welmity_admin.hospital_commercial b join welmity_admin.hospital_master h on h.slug=b.hospital_slug
 where b.kind='Business contact' and b.status='active' and h.onboarding<>'suspended' and (b.starts_on is null or b.starts_on<=(now() at time zone 'Asia/Kolkata')::date) and (b.expires_on is null or b.expires_on>=(now() at time zone 'Asia/Kolkata')::date)
 and (nullif(trim(b.contact_email),'') is not null or nullif(trim(b.contact_phone),'') is not null)
 union all
 select 'doctor:'||slug,'doctor','doctor-master',name,null,city,null,null,website,null,null,onboarding,slug,null,updated_at::text
 from welmity_admin.doctor_master where onboarding<>'suspended'
 union all
 select 'staff:'||id::text,'staff','staff-account',display_name,null,null,email,null,null,null,null,'active',id::text,null,null
 from welmity_admin.users where active
), normalized as (
 select *,case when trim(email) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then lower(trim(email)) end as email_key,
 case when regexp_replace(trim(phone),'[() .-]','','g') ~ '^[+][1-9][0-9]{6,14}$' then regexp_replace(trim(phone),'[() .-]','','g') end as phone_key from directory
), candidates as (
 select *,((email_key is not null and count(*) over(partition by email_key)>1) or (phone_key is not null and count(*) over(partition by phone_key)>1)) as duplicate from normalized
)`;
export async function listContactDirectory(c:PoolClient,scope:DirectoryScope){
 if(scope==='overview'||scope==='settings'){
  const {rows}=await c.query<DirectoryCounts>(projection+` select count(*)::int as total,count(*) filter(where category='enquiry')::int as enquiry,count(*) filter(where category='hospital')::int as hospital,count(*) filter(where category='doctor')::int as doctor,count(*) filter(where category='staff')::int as staff,count(*) filter(where email_key is not null or phone_key is not null)::int as reachable,count(*) filter(where duplicate)::int as duplicates,count(*) filter(where category='enquiry' and status<>'closed')::int as callback from candidates`);
  return {counts:rows[0],rows:[],total:0};
 }
 // Fixed allowlisted scope and bound parameter. Search is explicitly scoped to a bounded snapshot, not the whole database.
 const {rows}=await c.query<DirectoryRow&{total_count:number}>(projection+` select key,category,source,name,organization,location,email,phone,website,method,consent,status,reference,expires,updated,duplicate,count(*) over()::int as total_count from candidates where ($1='all' or category=$1 or ($1='duplicates' and duplicate) or ($1='preferences' and (email is not null or phone is not null))) order by name,key limit 250`,[scope]);
 return {counts:null,total:rows[0]?.total_count??0,rows:rows.map(({total_count,...r})=>r)};
}

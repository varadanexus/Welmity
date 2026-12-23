import type {PoolClient} from 'pg';
import {normalizeDirectoryPhone} from '../admin/whatsapp-directory-matching';
import {livePhoneDigest,liveRecipientKeyFingerprint,openLivePhone} from '../admin/whatsapp-live-recipient-crypto';
import {openContactField,openCustomerProfile} from './whatsapp-customer-profile-crypto';
type ContactRow=Record<string,any>;
export class RequestError extends Error{
 readonly status:number;
 constructor(status:number,message:string){super(message);this.status=status;}
}
export const fail=(status:number,message:string):never=>{throw new RequestError(status,message)};
export const directoryCandidates=`with candidates as (

    select
     'amity'::text as source,
     reference::text as reference,
     'enquiry'::text as category,
     coalesce(to_jsonb(e)#>>'{operational_details,full_name}',name) name,
     nullif(coalesce(nullif(coalesce(to_jsonb(e)#>>'{operational_details,whatsapp}',to_jsonb(e)#>>'{manual_details,whatsapp}'),''),to_jsonb(e)#>>'{operational_details,mobile}',to_jsonb(e)#>>'{manual_details,mobile}',nullif(website_details->>'phone',''),case when method<>'email' then contact end),'') as phone
    from welmity_admin.amity_live_enquiries e
    where expires_at>now() and archived_at is null
    and status<>'closed'
    and (e.source<>'manual' or to_jsonb(e)#>>'{manual_details,permission}'='granted')
    and coalesce(to_jsonb(e)#>>'{operational_details,preferred_contact_method}',method) in ('phone','whatsapp')

    union all

    select
     'standalone',
     id::text,
     category,
     name,
     phone
    from welmity_admin.directory_business_contacts
    where status='active'
    and expires_at>now()

    union all

    select
     'hospital-business',
     b.id::text,
     'hospital',
     coalesce(nullif(trim(b.contact_name),''),h.name),
     b.contact_phone
    from welmity_admin.hospital_commercial b
    join welmity_admin.hospital_master h
     on h.slug=b.hospital_slug
    where b.kind='Business contact'
    and b.status='active'
    and h.onboarding<>'suspended'
    and (
     b.starts_on is null or
     b.starts_on<=(now() at time zone 'Asia/Kolkata')::date
    )
    and (
     b.expires_on is null or
     b.expires_on>=(now() at time zone 'Asia/Kolkata')::date
    )

   )
`;
export function verifiedNumber(row:ContactRow){
 const phone=openLivePhone(row.phone_ciphertext);
 if(row.key_fingerprint!==liveRecipientKeyFingerprint()||livePhoneDigest(phone)!==row.phone_digest||row.phone_suffix!==phone.slice(-4))
  throw new RequestError(409,'Contact verification unavailable.');
 return phone;
}
export async function matchesFor(c:PoolClient,phone:string,key?:string){
 return (await c.query(directoryCandidates+`select source||':'||reference as key,name,category from candidates
  where regexp_replace(trim(phone),'[() .-]','','g')=$1 and ($2::text is null or source||':'||reference=$2)
  order by source,reference limit 50`,[phone,key??null])).rows;
}
const fields={firstName:80,lastName:80,alternate:35,email:180,channel:20,state:100,city:100,tags:160,notes:600};
export function extraFields(input:ContactRow){
 const values:Record<string,string>={};
 for(const [key,max] of Object.entries(fields)){
  const value=input[key]??'';
  if(typeof value!=='string'||value.length>max||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(value))fail(400,'Invalid or oversized contact field.');
  values[key]=value.trim().normalize('NFC');
 }
 if(values.email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(values.email))fail(400,'Invalid email.');
 if(!['','WhatsApp','Email','Phone'].includes(values.channel))fail(400,'Invalid channel.');
 if(values.alternate)values.alternate=normalizeDirectoryPhone(values.alternate)??fail(400,'Invalid alternate number.');
 return values;
}
export async function contactInfo(c:PoolClient,row:ContactRow){
 const id=row.recipient_id;
 const legacy=row.profile_ciphertext?openCustomerProfile(id,row.profile_ciphertext,row.profile_key):{displayName:'',country:'',organization:'',language:''};
 const extra=row.details_ciphertext?extraFields(JSON.parse(openContactField('details/'+id,row.details_ciphertext))):extraFields({});
 const link=row.directory_key?(await matchesFor(c,verifiedNumber(row),row.directory_key))[0]:null;
 return {...extra,...legacy,firstName:extra.firstName,email:extra.email,tags:extra.tags,displayName:link?.name||legacy.displayName||[extra.firstName,extra.lastName].filter(Boolean).join(' '),
  preferred:legacy.displayName,directoryKey:row.directory_key??'',linkedName:link?.name??''};
}

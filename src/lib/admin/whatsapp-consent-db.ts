import type {PoolClient} from 'pg';
import type {ConsentSnapshot,ConsentState,ConsentEvent,ConsentContact,RecordedConsent} from './whatsapp-consent-types';
import {consentTransitions} from './whatsapp-consent-types';
if(typeof window!=='undefined')throw Error('Server-only module');
type Client=Pick<PoolClient,'query'>;
type Result={ok:true;event:string;target:string}|{ok:false;status:number;error:string};
const err=(status:number,error:string):Result=>({ok:false,status,error});
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
async function authorize(c:Client,id:string){
 if(!uuid(id))return false;
 await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[id]);
 return (await c.query("select exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) as authorized")).rows[0]?.authorized===true;
}
export async function consentSchemaAvailable(c:Client){return (await c.query("select to_regclass('welmity_admin.whatsapp_test_consent') is not null and to_regclass('welmity_admin.whatsapp_test_consent_events') is not null as consent_available")).rows[0]?.consent_available===true}
export async function hasTestConsent(c:Client,contactId:string){
 if(!uuid(contactId)||!await consentSchemaAvailable(c))return false;
 return (await c.query("select exists(select 1 from welmity_admin.whatsapp_test_consent where contact_id=$1 and state='granted') as consent_granted",[contactId])).rows[0]?.consent_granted===true;
}
export async function whatsappConsent(c:Client,id:string):Promise<ConsentSnapshot>{
 if(!await authorize(c,id))throw Error('Consent access changed.');
 if(!await consentSchemaAvailable(c))return {available:false,contacts:[],events:[],counts:null,liveDeliveryEnabled:false};
 const contacts=(await c.query("select k.id,k.test_reference,k.category,coalesce(p.state,'not_recorded') as state,coalesce(p.revision,-1) as revision,p.updated_at from welmity_admin.whatsapp_contacts k left join welmity_admin.whatsapp_test_consent p on p.contact_id=k.id order by k.created_at desc,k.id limit 200")).rows as ConsentContact[];
 const events=(await c.query("select e.id,e.contact_id,k.test_reference,e.previous_state,e.state,e.revision,e.created_at from welmity_admin.whatsapp_test_consent_events e join welmity_admin.whatsapp_contacts k on k.id=e.contact_id order by e.created_at desc,e.id limit 1200")).rows as ConsentEvent[];
 const counts=(await c.query("select count(*)::int as total,count(*) filter(where p.state is null)::int as not_recorded,count(*) filter(where p.state='granted')::int as granted,count(*) filter(where p.state='declined')::int as declined,count(*) filter(where p.state='withdrawn')::int as withdrawn from welmity_admin.whatsapp_contacts k left join welmity_admin.whatsapp_test_consent p on p.contact_id=k.id")).rows[0] as ConsentSnapshot['counts'];
 return {available:true,contacts,events,counts,liveDeliveryEnabled:false};
}
export async function whatsappConsentChange(c:Client,id:string,b:Record<string,unknown>):Promise<Result>{
 if(!await authorize(c,id))return err(403,'Owner access required.');
 if(!await consentSchemaAvailable(c))return err(409,'Test consent migration required.');
 if(Object.keys(b).length!==4||b.action!=='whatsapp-test-consent-record'||!uuid(b.contactId)||typeof b.revision!=='number'||!Number.isSafeInteger(b.revision)||b.revision< -1||b.revision>=2147483647||!['granted','declined','withdrawn'].includes(String(b.state))||typeof b.state!=='string')return err(400,'Invalid test consent request.');
 const contact=(await c.query('select id from welmity_admin.whatsapp_contacts where id=$1',[b.contactId])).rows[0];
 if(!contact)return err(404,'Generated test contact required.');
 const row=(await c.query('select state,revision from welmity_admin.whatsapp_test_consent where contact_id=$1 for update',[b.contactId])).rows[0];
 const previous:ConsentState=row?.state??'not_recorded';
 if((row?.revision??-1)!==b.revision||!consentTransitions(previous).includes(b.state as RecordedConsent))return err(409,'Consent changed or transition is not permitted. Refresh first.');
 if(b.state!=='withdrawn'&&(await c.query('select count(*)::int as n from welmity_admin.whatsapp_test_consent_events')).rows[0].n>=1000)return err(409,'Test consent history limit reached.');
 const updated=row?await c.query('update welmity_admin.whatsapp_test_consent set state=$2,revision=revision+1,updated_by=$3,updated_at=now() where contact_id=$1 and revision=$4 returning contact_id',[b.contactId,b.state,id,b.revision]):await c.query('insert into welmity_admin.whatsapp_test_consent(contact_id,state,updated_by) values($1,$2,$3) returning contact_id',[b.contactId,b.state,id]);
 if(!updated.rowCount)return err(409,'Consent changed. Refresh first.');
 // Append-only event is created by the database trigger in this same transaction.
 return {ok:true,event:'test_consent_'+b.state,target:b.contactId};
}

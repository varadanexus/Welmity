import type {PoolClient} from 'pg';
if(typeof window!=='undefined')throw Error('Server-only module');
export type WhatsAppCounts={total:number;open:number;waiting:number;closed:number;archived:number};
export type WhatsAppRecent={test_reference:string;status:'open'|'waiting'|'closed'|'archived';updated_at:string};
export type WhatsAppSnapshot={available:boolean;counts:WhatsAppCounts|null;recent:WhatsAppRecent[];callbackOpen:number;operationsEnabled:false};
export async function whatsappDashboard(c:Pick<PoolClient,'query'>,actorId:string):Promise<WhatsAppSnapshot>{
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(actorId))throw Error('Invalid dashboard actor.');
 await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[actorId]);
 const identity=(await c.query("select exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) as authorized")).rows[0];
 if(identity?.authorized!==true)throw Error('Dashboard access changed.');
 const cb=(await c.query("select count(*)::int as n from welmity_admin.amity_live_enquiries where expires_at>now() and status<>'closed' and method='whatsapp'")).rows[0];
 const callbackOpen=cb.n as number;
 const table=(await c.query("select to_regclass('welmity_admin.whatsapp_conversations') is not null as available")).rows[0]?.available===true;
 if(!table)return {available:false,counts:null,recent:[],callbackOpen,operationsEnabled:false};
 const counts=(await c.query("select count(*)::int as total, count(*) filter(where status='open')::int as open, count(*) filter(where status='waiting')::int as waiting, count(*) filter(where status='closed')::int as closed, count(*) filter(where status='archived')::int as archived from welmity_admin.whatsapp_conversations")).rows[0] as WhatsAppCounts;
 const recent=(await c.query("select test_reference,status,updated_at from welmity_admin.whatsapp_conversations order by updated_at desc,id limit 20")).rows as WhatsAppRecent[];
 return {available:true,counts,recent,callbackOpen,operationsEnabled:false};
}

import assert from 'node:assert/strict';
import fs from 'node:fs';
import {registerHooks} from 'node:module';
registerHooks({resolve(s,c,n){return n(['./whatsapp-operations-types','./whatsapp-recipient-crypto','./whatsapp-dispatch-types'].includes(s)?s+'.ts':s,c);}});
const {whatsappDispatchRehearsal,whatsappDispatchRehearsalRun,dispatchRequest}=await import('../src/lib/admin/whatsapp-dispatch-db.ts');
const actor='00000000-0000-4000-8000-000000000001',recipient='00000000-0000-4000-8000-000000000002',request='00000000-0000-4000-8000-000000000003',another='00000000-0000-4000-8000-000000000004';
const day='2026-12-18',reference='WA-OP-000000000001';
const env={NODE_ENV:'development',WELMITY_WHATSAPP_RECIPIENT_REHEARSAL_ENABLED:'true',WELMITY_WHATSAPP_RECIPIENT_KEY:Buffer.alloc(32,7).toString('base64')};
const body={action:'whatsapp-dispatch-rehearse',requestId:request,recipientId:recipient,recipientRevision:1,policyRevision:2,purpose:'callback_coordination',outcome:'accepted',confirmFixtureOnly:true};
assert(dispatchRequest(body));
for(const b of [{...body,phone:'+12025550100'},{...body,contentSid:'HX'+'a'.repeat(32)},{...body,message:'test'},{...body,outcome:'delivered'},{...body,purpose:'authentication'},{...body,confirmFixtureOnly:false},{...body,recipientRevision:-1},{...body,policyRevision:'2'},{...body,requestId:'not-a-uuid'}])assert(!dispatchRequest(b));
function fixture({authorized=true,available=true,live=false,incoming=false,real=false,mode='preparation',policyRev=2,dailyLimit=3,perLimit=2,ready=true,security=true,recipientRev=1,consent='granted',archived=false,classification='rehearsal',missingRecipient=false,missingPolicy=false,records=new Map(),countOverride=null,insertionFailure=false}={}){
 const calls=[];
 const c={query:async(q,p=[])=>{
  calls.push({q,p});
  if(q.includes('set_config'))return {rows:[{}]};
  if(q.includes('as authorized'))return {rows:[{authorized}]};
  if(q.includes('as available'))return {rows:[{available}]};
  if(q.includes('from welmity_admin.whatsapp_operations_control where singleton'))return {rows:missingPolicy?[]:[{mode,revision:policyRev,planned_daily_limit:dailyLimit,planned_recipient_limit:perLimit,live_enabled:live,incoming_enabled:incoming,real_contacts_enabled:real}]};
  if(q.includes('key_fingerprint<>'))return {rows:[{ready}]};
  if(q.includes('whatsapp_webhook_rehearsal_receipts group by'))return {rows:[{ready:security}]};
  if(q.startsWith('select id,reference,revision,archived'))return {rows:missingRecipient||p[0]!==recipient?[]:[{id:recipient,reference,revision:recipientRev,archived,consent_state:consent,data_class:classification}]};
  if(q.includes('as per_recipient from welmity_admin.whatsapp_dispatch_rehearsals')){const values=[...records.values()],today=values.filter(x=>x.day===day);return {rows:[countOverride??{day,total:values.length,daily:today.length,per_recipient:today.filter(x=>x.recipient_id===p[0]).length}]};}
  if(q.includes('as used_today'))return {rows:missingRecipient||archived||consent!=='granted'||classification!=='rehearsal'?[]:[{id:recipient,reference,revision:recipientRev,category:'patient',used_today:[...records.values()].filter(x=>x.day===day&&x.recipient_id===recipient).length}]};
  if(q.startsWith('select d.request_id'))return {rows:q.includes('where d.request_id=$1')?(records.has(p[0])?[records.get(p[0])]:[]):[...records.values()].reverse()};
  if(q.startsWith('insert into welmity_admin.whatsapp_dispatch_rehearsals')){const [request_id,recipient_id,recipient_revision,policy_revision,purpose,outcome,created_by]=p;if(insertionFailure||records.has(request_id))return {rows:[],rowCount:0};records.set(request_id,{request_id,recipient_id,reference,recipient_revision,policy_revision,purpose,outcome,created_by,created_at:day+'T12:00:00Z',day,provider_requests:0,data_class:'rehearsal'});return {rows:[{request_id}],rowCount:1};}
  throw Error('Unexpected SQL: '+q);
 }};
 return {c,calls,records};
}
const invoke=(opt={},b=body,e=env)=>whatsappDispatchRehearsalRun(fixture(opt).c,actor,b,e);
assert.equal((await invoke({authorized:false})).status,403);
assert.equal((await invoke({},body,{...env,NODE_ENV:'production'})).status,403);
assert.equal((await invoke({},body,{...env,WELMITY_WHATSAPP_RECIPIENT_REHEARSAL_ENABLED:'false'})).status,403);
assert.equal((await invoke({}, {...body,raw:'wrong'})).status,400);
for(const opt of [{available:false},{live:true},{incoming:true},{real:true},{missingPolicy:true},{mode:'locked',dailyLimit:0},{dailyLimit:0},{policyRev:3},{ready:false},{security:false},{recipientRev:2},{consent:'withdrawn'},{consent:'not_recorded'},{archived:true},{classification:'real'},{missingRecipient:true}])assert.equal((await invoke(opt)).status,409,JSON.stringify(opt));
assert.equal((await invoke({},body,{...env,WELMITY_WHATSAPP_RECIPIENT_KEY:'bad'})).status,409);
for(const countOverride of [{day,total:100,daily:0,per_recipient:0},{day,total:3,daily:3,per_recipient:0},{day,total:2,daily:2,per_recipient:2}])assert.equal((await invoke({countOverride})).status,429);
assert.equal((await invoke({countOverride:{day,total:-1,daily:0,per_recipient:0}})).status,409);
const fx=fixture(),first=await whatsappDispatchRehearsalRun(fx.c,actor,body,env);assert(first.ok);assert.equal(first.result.replay,false);assert.equal(first.result.providerRequests,0);assert.equal(first.event,'operational_dispatch_rehearsed');assert.equal(fx.records.size,1);
const persisted=fixture({records:fx.records,mode:'locked',dailyLimit:0,consent:'withdrawn',ready:false,archived:true});
const replay=await whatsappDispatchRehearsalRun(persisted.c,actor,body,env);assert(replay.ok);assert.equal(replay.result.replay,true);assert.equal(replay.event,null);assert.equal(fx.records.size,1);assert(!persisted.calls.some(x=>x.q.startsWith('insert into')));
const conflict=await whatsappDispatchRehearsalRun(persisted.c,actor,{...body,purpose:'travel_coordination'},env);assert.equal(conflict.status,409);
const second=await whatsappDispatchRehearsalRun(fx.c,actor,{...body,requestId:another,outcome:'uncertain'},env);assert(second.ok);assert.equal(second.result.record.outcome,'uncertain');
assert.equal((await whatsappDispatchRehearsalRun(fx.c,actor,{...body,requestId:'00000000-0000-4000-8000-000000000005',outcome:'rejected'},env)).status,429);
const rejected=await invoke({}, {...body,outcome:'rejected'});assert(rejected.ok);assert.equal(rejected.result.record.outcome,'rejected');
await assert.rejects(()=>invoke({insertionFailure:true}),/insertion not confirmed/);
const snap=await whatsappDispatchRehearsal(fixture({records:fx.records}).c,actor,env);assert(snap.available);assert.equal(snap.total,2);assert.equal(snap.usedToday,2);assert.equal(snap.recipients[0].usedToday,2);assert.equal(snap.records.length,2);assert.equal(snap.liveEnabled,false);
assert(!(await whatsappDispatchRehearsal(fixture({available:false}).c,actor,env)).available);
await assert.rejects(()=>whatsappDispatchRehearsal(fixture({authorized:false}).c,actor,env),/access changed/);
for(const v of [first,replay,snap])for(const forbidden of [env.WELMITY_WHATSAPP_RECIPIENT_KEY,'phone_ciphertext','phone_digest','key_fingerprint','content_sid','provider_sid','phone_suffix','created_by'])assert(!JSON.stringify(v).includes(forbidden));
const sql=fs.readFileSync('supabase/migrations/'+fs.readdirSync('supabase/migrations').find(x=>/^\d{14}_welmity_whatsapp_dispatch_rehearsal\.sql$/.test(x)),'utf8');
for(const phrase of ["check(provider_requests=0)","check(data_class='rehearsal')","enable row level security","pg_advisory_xact_lock(784392613)","r.consent_state<>'granted'","r.revision<>new.recipient_revision","p.revision<>new.policy_revision","dispatch_day=d","Asia/Kolkata"])assert(sql.includes(phrase),phrase);
assert(!/grant update|grant delete|security definer/i.test(sql));
const src=fs.readFileSync('src/lib/admin/whatsapp-dispatch-db.ts','utf8');assert(!/\bfetch\s*\(|decrypt|sendMessage|api\.twilio|MessagingServiceSid/i.test(src.replace(/\/\/[^\n]*/g,'')));
const route=fs.readFileSync('src/app/api/welmity-admin/route.ts','utf8');assert(route.includes("if(m==='whatsapp-dispatch-rehearsal'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');"));assert(route.includes("if(result.event)await log(c,a.id,result.event,'whatsapp',result.target);"));
assert(fs.readFileSync('src/app/admin/whatsapp-rehearsal-controls.tsx','utf8').includes('<WhatsAppDispatchRehearsal reloadKey={reload}/>'));
console.log('PASS: owner/development guards, strict fictional dispatch fields, policy and consent revisions, archived/withdrawn denial, key/security prerequisites, daily IST/recipient/lifetime limits, accepted/rejected/unknown all consume capacity, persisted exact replay/conflict, no replay audit write, append-only RLS and no provider transport. Mock database only.');

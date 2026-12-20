import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {registerHooks} from 'node:module';
registerHooks({resolve(s,c,n){if(s.startsWith('.')&&c.parentURL){const u=new URL(s+'.ts',c.parentURL);if(fs.existsSync(fileURLToPath(u)))return n(s+'.ts',c);}return n(s,c);}});
const {summarizeRelease,whatsappReleaseReview}=await import('../src/lib/admin/whatsapp-release-review-db.ts');
const {releaseReviewText}=await import('../src/lib/admin/whatsapp-release-review-types.ts');
const {operationalPurposeList}=await import('../src/lib/admin/whatsapp-operations-types.ts');
const actor='00000000-0000-4000-8000-000000000001',recipient='00000000-0000-4000-8000-000000000002',run='00000000-0000-4000-8000-000000000003';
const reference='WA-OP-000000000001',now=new Date('2026-12-18T15:00:00Z'),day='2026-12-18';
const env={NODE_ENV:'development',WELMITY_WHATSAPP_RECIPIENT_REHEARSAL_ENABLED:'true',WELMITY_WHATSAPP_RECIPIENT_KEY:Buffer.alloc(32,8).toString('base64')};
const policy={mode:'preparation',revision:2,planned_daily_limit:3,planned_recipient_limit:2,live_enabled:false,incoming_enabled:false,real_contacts_enabled:false,updated_at:now};
const templates=operationalPurposeList.map(p=>({purpose:p.key,mapped:false,sid_suffix:null,content_sid:null,revision:0,provider_verified:false,updated_at:null}));
const dbRows=['accepted','uncertain'].map((outcome,i)=>({request_id:'00000000-0000-4000-8000-00000000000'+(i+4),recipient_id:recipient,reference,recipient_revision:1,policy_revision:2,purpose:'callback_coordination',outcome,created_at:now,day,provider_requests:0,data_class:'rehearsal'}));
function fixture({owner=true,available=true,locked=false,live=false,replay=1,dispatchAudit=2,records=dbRows}={}){
 const calls=[];
 const c={query:async(q,p=[])=>{
  calls.push({q,p});
  assert(/^select /i.test(q),'Unexpected non-read SQL: '+q);
  if(q.includes('set_config'))return {rows:[{}]};
  if(q.includes('as authorized'))return {rows:[{authorized:owner}]};
  if(q.includes('as available'))return {rows:[{available}]};
  if(q.includes('from welmity_admin.whatsapp_operations_control where singleton'))return {rows:[{...policy,mode:locked?'locked':'preparation',planned_daily_limit:locked?0:3,live_enabled:live}]};
  if(q.includes('from welmity_admin.whatsapp_operational_templates order by purpose'))return {rows:templates};
  if(q.includes('distinct on (purpose)'))return {rows:[]};
  if(q.includes("interval '60 seconds'"))return {rows:[{recent:0,daily:0}]};
  if(q.includes('count(*)::int as count from welmity_admin.whatsapp_webhook_rehearsal_receipts'))return {rows:[{count:2}]};
  if(q.includes('group by run_id order by'))return {rows:[{run_id:run,created_at:now,receipt_count:2}]};
  if(q.includes('group by run_id having count(*)=2'))return {rows:[{ready:true}]};
  if(q.includes('key_fingerprint<>'))return {rows:[{ready:true}]};
  if(q.includes('as per_recipient from welmity_admin.whatsapp_dispatch_rehearsals'))return {rows:[{day,total:records.length,daily:records.length,per_recipient:0}]};
  if(q.includes('as used_today'))return {rows:[{id:recipient,reference,category:'patient',revision:1,used_today:records.length}]};
  if(q.startsWith('select d.request_id'))return {rows:records};
  if(q.includes('as webhook_replays'))return {rows:[{webhook_replays:replay,dispatch_records:dispatchAudit}]};
  throw Error('Unexpected SQL: '+q);
 }};
 return {c,calls};
}
let network=0;const oldFetch=globalThis.fetch;globalThis.fetch=async()=>{network++;throw Error('Network must not be invoked');};
try{
 const fx=fixture(),v=await whatsappReleaseReview(fx.c,actor,env);
 assert.equal(v.interlockConfirmed,true);assert.equal(v.preparation,'open');assert.equal(v.plannedDailyLimit,3);assert.equal(v.webhookRuns,1);assert.equal(v.dispatchAttempts,2);assert.equal(v.fixtureRecipients,1);assert.equal(v.freshUtilityMetadata,0);assert.equal(v.providerRequests,0);assert.equal(v.liveReleaseAllowed,false);
 const state=(v,key)=>v.evidence.find(e=>e.key===key).state;
 for(const key of ['interlock','recipient','key','webhook','webhook-replay','accept','unknown','dispatch-audit'])assert.equal(state(v,key),'observed',key);
 for(const key of ['freeze','reject','template-map'])assert.equal(state(v,key),'pending',key);
 assert.equal(v.requirements.length,6);
 const all=await whatsappReleaseReview(fixture({locked:true}).c,actor,env);assert.equal(state(all,'freeze'),'observed');assert.equal(all.preparation,'locked');assert.equal(all.liveReleaseAllowed,false);
 const mismatch=await whatsappReleaseReview(fixture({dispatchAudit:1,replay:0}).c,actor,env);assert.equal(state(mismatch,'dispatch-audit'),'pending');assert.equal(state(mismatch,'webhook-replay'),'pending');
 const empty=await whatsappReleaseReview(fixture({records:[],dispatchAudit:0}).c,actor,env);assert.equal(empty.dispatchAttempts,0);assert.equal(state(empty,'accept'),'pending');assert.equal(state(empty,'dispatch-audit'),'pending');
 for(const opt of [{available:false},{live:true}]){const unavailable=await whatsappReleaseReview(fixture(opt).c,actor,env);assert.equal(unavailable.interlockConfirmed,false);assert.equal(unavailable.liveReleaseAllowed,false);assert.equal(unavailable.dispatchAttempts,null);assert.equal(state(unavailable,'accept'),'unavailable');}
 await assert.rejects(()=>whatsappReleaseReview(fixture({owner:false}).c,actor,env),/access changed/);
 const report=releaseReviewText(v);assert(report.includes('Live release: BLOCKED'));assert(report.includes('Provider requests by this review: 0'));
 for(const forbidden of [env.WELMITY_WHATSAPP_RECIPIENT_KEY,actor,recipient,reference,run,dbRows[0].request_id,'configuration_binding','phone_ciphertext','content_sid','sid_suffix']){assert(!JSON.stringify(v).includes(forbidden));assert(!report.includes(forbidden));}
 assert.equal(network,0);
 const route=fs.readFileSync('src/app/api/welmity-admin/route.ts','utf8');assert(route.includes("if(m==='whatsapp-release-review'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');await lock(c);return whatsappReleaseReview(c,a.id);}"));assert(!route.includes("b.action==='whatsapp-release-review'"));
 assert(fs.readFileSync('src/app/admin/whatsapp-rehearsal-controls.tsx','utf8').includes('<WhatsAppReleaseReviewPanel reloadKey={reload}/>'));
 console.log('PASS: owner-only read-only review, real counts vs unavailable schema, persisted webhook replay/audit reconciliation, preparation lock, distinct fictional outcomes, metadata limitations, redaction, immutable live-release denial, no provider network or mutation. Mock DB only.');
}finally{globalThis.fetch=oldFetch;}

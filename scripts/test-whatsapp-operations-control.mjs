import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {validSettings,dailyRestrictions,budgetRestriction,correlatedReceiptNotice} from '../src/lib/admin/whatsapp-live-controls.ts';
registerHooks({resolve(s,c,next){
 if(s==='next/server')return {shortCircuit:true,url:'data:text/javascript,export const NextRequest=Request,NextResponse=Response,after=()=>{}'};
 if(s.endsWith('/admin/db'))return {shortCircuit:true,url:'data:text/javascript,export const transaction=globalThis.operationsTx,adminOrigin=()=>new URL("https://ops.invalid")'};
 if(s.startsWith('.')&&!/\.[a-z]+$/i.test(s))return next(s+'.ts',c);
 return next(s,c);
}});
const {environmentStatus,featureState}=await import('../src/lib/server/whatsapp-live-controls.ts');
const settings={master_enabled:true,inbound_enabled:true,outbound_enabled:true,freeform_enabled:true,template_enabled:true,inbound_attachments_enabled:true,outbound_attachments_enabled:true,daily_limit_enabled:true,recipient_limit_enabled:true,budget_enabled:true,daily_limit:25,recipient_daily_limit:3};
assert(validSettings(settings));
assert(validSettings({...settings,daily_limit:100000,recipient_daily_limit:10000}));
assert(!validSettings({...settings,daily_limit:100001}));
assert(!validSettings({...settings,daily_limit:2}));
assert(validSettings({...settings,daily_limit_enabled:false,daily_limit:2}));
assert(!validSettings({...settings,recipient_daily_limit:2.5}));
assert.deepEqual(dailyRestrictions(settings,25,3),['Global daily dispatch limit reached (25/25).','Recipient daily dispatch limit reached (3/3).']);
assert.deepEqual(dailyRestrictions({...settings,recipient_limit_enabled:false},24,9),[]);
assert.deepEqual(dailyRestrictions({...settings,daily_limit_enabled:false},99,2),[]);
assert.equal(budgetRestriction({cap:20,used:15,freeform:6,template:5},true,'freeform'),'Monthly messaging budget exhausted.');
assert.equal(budgetRestriction({cap:20,used:15,freeform:6,template:5},true,'template'),null);
assert.equal(budgetRestriction({cap:20,used:50,freeform:6,template:5},false,'freeform'),null);
assert.match(budgetRestriction({cap:null,used:null,freeform:null,template:null},false,'freeform'),/not configured/);
const pending={requestId:'original',status:'queued'};
assert.match(correlatedReceiptNotice(pending,{requestId:'different',status:'read'}),/pending/);
for(const status of ['read','delivered'])assert.equal(correlatedReceiptNotice(pending,{requestId:'original',status}),null);
assert.match(correlatedReceiptNotice(pending,{requestId:'original',status:'failed'}),/could not be delivered/);

const synthetic={WELMITY_WHATSAPP_PUBLIC_ORIGIN:'https://ops.invalid',WELMITY_TWILIO_AUTH_TOKEN:'x'.repeat(32),WELMITY_TWILIO_ACCOUNT_SID:'AC'+'1'.repeat(32),WELMITY_TWILIO_API_KEY_SID:'SK'+'2'.repeat(32),WELMITY_TWILIO_API_KEY_SECRET:'synthetic',WELMITY_WHATSAPP_FROM:'whatsapp:+12025550100',WELMITY_WHATSAPP_ENABLED:'true',WELMITY_WHATSAPP_FREEFORM_ENABLED:'true',WELMITY_WHATSAPP_INBOX_CAPTURE:'true',WELMITY_WHATSAPP_ATTACHMENTS_ENABLED:'true',WELMITY_WHATSAPP_OUTBOUND_ATTACHMENTS_ENABLED:'true',WELMITY_GDRIVE_ENABLED:'true',WELMITY_GDRIVE_SERVICE_ACCOUNT_JSON:'synthetic'};
const release={...settings,revision:0,real_contacts_enabled:true},cb={inbound_enabled:true,status_enabled:true},inbox={enabled:true};
const features=(c,e=synthetic)=>featureState(c,inbox,cb,environmentStatus(e));
assert(Object.values(features(release)).every(f=>f.effective));
assert(Object.values(features({...release,master_enabled:false})).every(f=>!f.effective));
assert(features({...release,outbound_enabled:false}).inbound.effective);
assert(!features({...release,outbound_enabled:false}).template.effective);
assert(features({...release,inbound_attachments_enabled:false}).outboundMedia.effective);
assert(!features({...release,inbound_enabled:false}).inboundMedia.effective);
assert(features(release,{...synthetic,WELMITY_WHATSAPP_ENABLED:'false'}).freeform.reasons.includes('Disabled by deployment configuration'));
assert(features(release,{...synthetic,WELMITY_TWILIO_API_KEY_SECRET:''}).template.reasons.includes('Provider configuration unavailable.'));

Object.assign(process.env,synthetic);
let authorized=true,fresh=true,updates=0,stale=false,master=false;
const id='00000000-0000-4000-8000-000000000001';
globalThis.fetch=()=>assert.fail('No provider calls allowed');
globalThis.operationsTx=fn=>fn({query:async(sql,args)=>{
 if(sql.includes(' as fresh'))return {rows:[{fresh}]};
 if(sql.includes('from welmity_admin.sessions'))return {rows:authorized?[{id}]:[]};
 if(sql.includes('set_config')||sql.includes('pg_advisory_xact_lock')||sql.includes('select request_id,recipient_id'))return {rows:[]};
 if(sql.includes('whatsapp_live_save_controls')){if(stale)throw Object.assign(Error(),{code:'PWO02'});updates++;assert.deepEqual(JSON.parse(args[1]),settings);return {rows:[{revision:1}]};}
 if(sql.includes('l.master_enabled'))return {rows:[{...release,master_enabled:master,inbox_enabled:true,retention_days:365,callback_inbound:true,callback_status:true}]};
 assert.fail('Unexpected SQL: '+sql);
}});
const {POST}=await import('../src/app/api/welmity-whatsapp-live/route.ts');
const post=(body,origin='https://ops.invalid',cookie=true)=>{
 const r=new Request('https://ops.invalid/api/welmity-whatsapp-live',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
 return POST(Object.assign(r,{nextUrl:new URL(r.url),cookies:{get:()=>cookie?{value:'synthetic'}:undefined}}));
};
const save={action:'save_controls',revision:0,settings,confirm:true};
assert.equal((await post(save,'https://wrong.invalid')).status,403);
assert.equal((await post(save,undefined,false)).status,401);
authorized=false;assert.equal((await post(save)).status,403);authorized=true;
fresh=false;assert.equal((await post(save)).status,403);fresh=true;
assert.equal((await post({...save,confirm:false})).status,400);
stale=true;assert.equal((await post(save)).status,409);stale=false;
assert.equal(updates,0);
assert.deepEqual(await (await post(save)).json(),{ok:true,revision:1});
for(const action of ['send','send_freeform','send_outbound_attachment']){
 const response=await post({action,requestId:id,recipientId:id,conversationId:id,purpose:'enquiry_acknowledgement',text:'synthetic'});
 assert.equal(response.status,409);assert.match((await response.json()).error,/Live messaging disabled/);
}
master=true;process.env.WELMITY_WHATSAPP_ENABLED='false';
assert.match((await (await post({action:'send',requestId:id,recipientId:id,purpose:'enquiry_acknowledgement'})).json()).error,/Disabled by deployment configuration/);
console.log('PASS: Operations Control authorization, revisions, limits, budget, messaging/environment precedence and exact receipt correlation');
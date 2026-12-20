import assert from 'node:assert/strict';
import fs from 'node:fs';
import {registerHooks} from 'node:module';
registerHooks({resolve(s,c,n){return n(['../admin/whatsapp-webhook-security-types','./whatsapp-operational-webhook-security','../server/whatsapp-operational-webhook-security','../server/whatsapp-operational-webhook-fixtures'].includes(s)?s+'.ts':s,c);}});
const {webhookConfigReadiness,parseWebhookForm,validFixtureSignature,fixtureSignature,fixtureReceipt,inspectFixtureRequest,WEBHOOK_PATHS,WEBHOOK_BODY_LIMIT,webhookStatusDisposition}=await import('../src/lib/server/whatsapp-operational-webhook-security.ts');
const {runWebhookFixtureSuite}=await import('../src/lib/server/whatsapp-operational-webhook-fixtures.ts');
const {whatsappWebhookSecurity,whatsappWebhookSecurityRun}=await import('../src/lib/admin/whatsapp-webhook-security-db.ts');
const actor='00000000-0000-4000-8000-000000000001',run='00000000-0000-4000-8000-000000000002';
const env={NODE_ENV:'development',WELMITY_WHATSAPP_WEBHOOK_PUBLIC_ORIGIN:'https://welmity.com',WELMITY_TWILIO_WEBHOOK_AUTH_TOKEN:'a'.repeat(32),WELMITY_WHATSAPP_WEBHOOK_EVENT_KEY:Buffer.alloc(32,9).toString('base64'),WELMITY_TWILIO_ACCOUNT_SID:'AC'+'a'.repeat(32),WELMITY_WHATSAPP_FROM:'whatsapp:+12025550100',WELMITY_TWILIO_API_KEY_SECRET:'not-the-auth-token'};
assert.deepEqual(Object.values(webhookConfigReadiness(env)),[true,true,true,true,true]);assert.deepEqual(Object.values(webhookConfigReadiness({})),[false,false,false,false,false]);
assert.equal(webhookConfigReadiness({...env,WELMITY_WHATSAPP_WEBHOOK_PUBLIC_ORIGIN:'https://welmity.com.evil.invalid'}).originConfigured,false);
assert.equal(webhookConfigReadiness({...env,WELMITY_TWILIO_WEBHOOK_AUTH_TOKEN:undefined}).authTokenConfigured,false);
assert.equal(webhookConfigReadiness({...env,WELMITY_WHATSAPP_WEBHOOK_EVENT_KEY:'bad'}).eventKeyConfigured,false);
const inboundPublic=fs.readFileSync('src/app/api/welmity-whatsapp-webhook/route.ts','utf8');
const statusPublic=fs.readFileSync('src/app/api/welmity-whatsapp-webhook/status/route.ts','utf8');
for(const source of [inboundPublic,statusPublic]) assert(!source.includes('sendLiveOperationalTemplate'));
assert.match(inboundPublic,/if\(!liveCallbackConfigured\(\)\)return closed\(\)/);
assert.match(inboundPublic,/if\(!validateTwilioFormSignature\(url,body,req.headers.get\('x-twilio-signature'\)\)\)return closed\(403\)/);
assert.match(statusPublic,/const parsed=parseStatusCallback\(new URL\(r.url\).search,raw,r.headers.get\('x-twilio-signature'\)\);\s*if\(!parsed.ok\)return xml\(parsed.status\);\s*const \{sid,status,digest,binding\}=parsed.value;\s*await transaction/);
const callbackSecurity=fs.readFileSync('src/lib/server/whatsapp-live-callback-security.ts','utf8');
assert.match(callbackSecurity,/function parseStatusCallback[^\n]*\{\s*if\(!liveCallbackConfigured\(env\)\)return \{ok:false,status:404\}/);
assert.equal((callbackSecurity.match(/if\(!validateTwilioFormSignature\(url,p,signature,env\)\)return \{ok:false,status:403\}/g)||[]).length,2);
const {parseStatusCallback,twilioSignature}=await import('../src/lib/server/whatsapp-live-callback-security.ts');
const callbackEnv={WELMITY_WHATSAPP_PUBLIC_ORIGIN:'https://welmity.com',WELMITY_TWILIO_AUTH_TOKEN:'a'.repeat(32),WELMITY_WHATSAPP_FROM:'whatsapp:+12025550100',WELMITY_TWILIO_ACCOUNT_SID:'AC'+'a'.repeat(32)};
const callbackForm=new URLSearchParams({MessageSid:'SM'+'a'.repeat(32),MessageStatus:'delivered',AccountSid:callbackEnv.WELMITY_TWILIO_ACCOUNT_SID,From:callbackEnv.WELMITY_WHATSAPP_FROM,To:'whatsapp:+12025550101'});
for(const search of ['', '?request=00000000-0000-4000-8000-000000000001&proof='+'b'.repeat(64)]){
 const sig=twilioSignature(callbackEnv.WELMITY_WHATSAPP_PUBLIC_ORIGIN+'/api/welmity-whatsapp-webhook/status'+search,callbackForm,callbackEnv.WELMITY_TWILIO_AUTH_TOKEN);
 assert.equal(parseStatusCallback(search,callbackForm.toString(),sig,callbackEnv).ok,true);
 assert.deepEqual(parseStatusCallback(search,callbackForm.toString(),'invalid',callbackEnv),{ok:false,status:403});
 assert.deepEqual(parseStatusCallback(search,callbackForm.toString(),sig,{}),{ok:false,status:404});
}
const suite=await runWebhookFixtureSuite(run);assert.equal(suite.checks.length,21);assert(suite.checks.every(c=>c.passed),JSON.stringify(suite.checks.filter(c=>!c.passed)));assert.equal(suite.receipts.length,2);assert.equal(suite.conflicts.length,2);const repeat=await runWebhookFixtureSuite(run);assert.deepEqual(repeat,suite);const next=await runWebhookFixtureSuite(actor);assert.notEqual(next.receipts[0].eventKey,suite.receipts[0].eventKey);
for(const r of [...suite.receipts,...suite.conflicts]){for(const k of ['eventKey','messageKey','payloadDigest'])assert.match(r[k],/^[a-f0-9]{64}$/);assert.deepEqual(Object.keys(r).sort(),['eventKey','kind','messageKey','payloadDigest','state']);}
for(const s of ['Body=x&Body=y','Body=%XX','Body=%FF','Body=x&&To=y','%42ody=x&Body=y','a','__proto__=x','Body=%00'])assert.equal(parseWebhookForm(Buffer.from(s)),null);
assert.equal(parseWebhookForm(Buffer.from('Body=+hello%2B+')).Body,' hello+ ');
assert.equal(parseWebhookForm(Buffer.from(Array.from({length:65},(_,i)=>'a'+i+'=x').join('&'))),null);
assert.equal(parseWebhookForm(Buffer.from('x'.repeat(WEBHOOK_BODY_LIMIT+1))),null);
assert.equal(validFixtureSignature('https://x.invalid',{A:'1'},'invalid','dummy'),false);
assert.equal(webhookStatusDisposition(null,'sent'),'unlinked');assert.equal(webhookStatusDisposition('sent','sent'),'duplicate');assert.equal(webhookStatusDisposition('sent','delivered'),'advance');assert.equal(webhookStatusDisposition('delivered','sent'),'stale');assert.equal(webhookStatusDisposition('read','undelivered'),'conflict');assert.equal(webhookStatusDisposition('failed','delivered'),'conflict');assert.equal(webhookStatusDisposition('sending','failed'),'advance');
function fixture({authorized=true,available=true,live=false,incoming=false,real=false,receipts=new Map(),recent=0,daily=0,countOverride=null,missing=false,collide=false}={}){
 const calls=[];const c={query:async(q,p)=>{calls.push({q,p});
 if(q.includes('set_config'))return {rows:[{}]};if(q.includes('as authorized'))return {rows:[{authorized}]};if(q.includes('as available'))return {rows:[{available}]};
 if(q.includes('from welmity_admin.whatsapp_operations_control'))return {rows:missing?[]:[{live_enabled:live,incoming_enabled:incoming,real_contacts_enabled:real}]};
 if(q.includes('as count from welmity_admin.whatsapp_webhook_rehearsal_receipts'))return {rows:[{count:countOverride??receipts.size}]};
 if(q.includes('group by run_id')){const groups=new Map();for(const v of receipts.values()){const r=groups.get(v.run_id)??{run_id:v.run_id,created_at:v.created_at,receipt_count:0};r.receipt_count++;groups.set(v.run_id,r);}return {rows:[...groups.values()].reverse()};}
 if(q.includes('as recent')&&q.includes('webhook_security_rehearsed'))return {rows:[{recent,daily}]};
 if(q.includes('where event_key=$1'))return {rows:receipts.has(p[0])?[receipts.get(p[0])]:[]};
 if(q.startsWith('insert into welmity_admin.whatsapp_webhook_rehearsal_receipts')){const [run_id,kind,state,event_key,message_key,payload_digest,created_by]=p;if(receipts.has(event_key))return {rowCount:0,rows:[]};receipts.set(event_key,{run_id,kind,state,event_key,message_key,payload_digest,created_by,created_at:new Date().toISOString()});return {rowCount:collide?0:1,rows:collide?[]:[{id:actor}]};}
 throw Error('Unknown SQL: '+q);
 }};return {c,calls,receipts};
}
const body={action:'whatsapp-webhook-security-rehearse',mode:'new',confirmFixtureOnly:true};
for(const b of [{...body,raw:'fake'},{...body,confirmFixtureOnly:false},{...body,mode:'live'},{...body,signature:'fake'}])assert.equal((await whatsappWebhookSecurityRun(fixture().c,actor,b,env)).status,400);
assert.equal((await whatsappWebhookSecurityRun(fixture({authorized:false}).c,actor,body,env)).status,403);
assert.equal((await whatsappWebhookSecurityRun(fixture().c,actor,body,{...env,NODE_ENV:'production'})).status,403);
for(const opt of [{available:false},{live:true},{incoming:true},{real:true},{missing:true},{countOverride:1}])assert.equal((await whatsappWebhookSecurityRun(fixture(opt).c,actor,body,env)).status,409);
assert.equal((await whatsappWebhookSecurityRun(fixture({recent:1,daily:1}).c,actor,body,env)).status,429);
assert.equal((await whatsappWebhookSecurityRun(fixture({daily:40}).c,actor,body,env)).status,429);
assert.equal((await whatsappWebhookSecurityRun(fixture({countOverride:40}).c,actor,body,env)).status,409);
assert.equal((await whatsappWebhookSecurityRun(fixture().c,actor,{...body,mode:'replay'},env)).status,409);
const fx=fixture();const recorded=await whatsappWebhookSecurityRun(fx.c,actor,body,env);assert(recorded.ok);assert.equal(recorded.result.created,2);assert.equal(recorded.result.replayed,2);assert.equal(recorded.result.conflicts,2);assert.equal(recorded.result.checks.length,24);assert(recorded.result.checks.every(c=>c.passed));assert.equal(recorded.result.providerRequests,0);assert.equal(fx.receipts.size,2);
const snapshot=await whatsappWebhookSecurity(fixture({receipts:fx.receipts}).c,actor,env);assert.equal(snapshot.receiptCount,2);assert.equal(snapshot.runs[0].receiptCount,2);assert.equal(snapshot.publicInboundEnabled,false);assert.equal(snapshot.publicStatusEnabled,false);
const persisted=fixture({receipts:fx.receipts});const replay=await whatsappWebhookSecurityRun(persisted.c,actor,{...body,mode:'replay'},env);assert(replay.ok);assert.equal(replay.result.created,0);assert.equal(replay.result.replayed,2);assert.equal(replay.result.conflicts,2);assert.equal(persisted.receipts.size,2);assert(!persisted.calls.some(x=>x.q.startsWith('insert into')));
assert.equal((await whatsappWebhookSecurity(fixture({available:false}).c,actor,env)).available,false);
await assert.rejects(()=>whatsappWebhookSecurityRun(fixture({collide:true}).c,actor,body,env),/unexpectedly already present/);
for(const v of [recorded,replay,snapshot])for(const secret of [env.WELMITY_TWILIO_WEBHOOK_AUTH_TOKEN,env.WELMITY_WHATSAPP_WEBHOOK_EVENT_KEY,env.WELMITY_WHATSAPP_FROM,'Fictional coordination acknowledgement','\"payloadDigest\":','\"eventKey\":','\"messageKey\":'])assert(!JSON.stringify(v).includes(secret), 'Unexpected disclosure: '+secret);
const file=fs.readdirSync('supabase/migrations').find(x=>/^\d{14}_welmity_whatsapp_webhook_security\.sql$/.test(x));assert(file);
const sql=fs.readFileSync('supabase/migrations/'+file,'utf8');assert(sql.includes("check(data_class='rehearsal')"));assert(sql.includes('event_key text not null unique'));assert(sql.includes('unique(run_id,kind)'));assert(sql.includes('enable row level security'));assert(!/grant update|grant delete|security definer|alter table welmity_admin.whatsapp_operations_control/i.test(sql));
const route=fs.readFileSync('src/app/api/welmity-admin/route.ts','utf8');assert(route.includes("if(m==='whatsapp-webhook-security'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');"));assert(route.includes("await log(c,a.id,result.event,'whatsapp',result.target);return {ok:true,result:result.result}"));
const source=fs.readFileSync('src/lib/server/whatsapp-operational-webhook-security.ts','utf8');assert(!/\bfetch\s*\(/.test(source));assert(fs.readFileSync('src/app/admin/whatsapp-rehearsal-controls.tsx','utf8').includes('<WhatsAppWebhookSecurity reloadKey={reload}/>'));
console.log('PASS: signed public callback source guards, reference HMAC/strict bounded form, signed channel/account binding, unsupported payload and delivery-state denial, persisted replay/conflict logic, capped owner-only RLS rehearsal, sanitized output and no provider network. Mock database and fixed fixtures only.');

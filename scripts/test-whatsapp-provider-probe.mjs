import assert from 'node:assert/strict';
import fs from 'node:fs';
import {whatsappProviderProbe,whatsappProviderProbeEnabled,whatsappProviderProbeConfigured,whatsappProbeQuota} from '../src/lib/server/whatsapp-provider-probe.ts';
const env={NODE_ENV:'development',WELMITY_WHATSAPP_PROVIDER_PROBE_ENABLED:'true',WELMITY_TWILIO_ACCOUNT_SID:'AC'+'a'.repeat(32),WELMITY_TWILIO_API_KEY_SID:'SK'+'b'.repeat(32),WELMITY_TWILIO_API_KEY_SECRET:'fake-secret-DO-NOT-RETURN',WELMITY_TWILIO_WHATSAPP_CONTENT_SID:'HX'+'c'.repeat(32),WELMITY_WHATSAPP_FROM:'whatsapp:+12025550124'};
const templateUrl='https://content.twilio.com/v1/Content/'+env.WELMITY_TWILIO_WHATSAPP_CONTENT_SID+'/ApprovalRequests';
const senderUrl='https://messaging.twilio.com/v2/Channels/Senders?Channel=whatsapp&PageSize=20';
const approval={account_sid:env.WELMITY_TWILIO_ACCOUNT_SID,sid:env.WELMITY_TWILIO_WHATSAPP_CONTENT_SID,whatsapp:{status:'approved',category:'AUTHENTICATION',name:'secret-template-name',rejection_reason:'private-error-text'}};
const sender={sender_id:env.WELMITY_WHATSAPP_FROM,sid:'XE'+'d'.repeat(32),status:'ONLINE',configuration:{waba_id:'private-id'},webhook:{callback_url:'https://private.callback.example'}};
const res=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json'}});
function mock(replies){const calls=[];return {calls,fetch:async(url,init)=>{calls.push({url,init});assert(replies.length);const value=replies.shift();if(value instanceof Error)throw value;return value;}};}
assert.equal(whatsappProviderProbeEnabled({}),false);
assert.equal(whatsappProviderProbeEnabled({...env,NODE_ENV:'production'}),false);
assert.equal(whatsappProviderProbeConfigured(env),true);
assert.equal(whatsappProviderProbeConfigured({...env,WELMITY_TWILIO_API_KEY_SECRET:' '}),false);
for(const e of [{}, {...env,NODE_ENV:'production'}, {...env,WELMITY_WHATSAPP_PROVIDER_PROBE_ENABLED:'false'}, {...env,WELMITY_WHATSAPP_FROM:'bad'}]){const f=mock([]);const r=await whatsappProviderProbe(e,f.fetch);assert.equal(f.calls.length,0);assert.equal(r.requests,0);}
const good=mock([res(approval),res({senders:[sender],meta:{next_page_url:'https://untrusted.example'}})]);
const result=await whatsappProviderProbe(env,good.fetch);
assert.deepEqual(good.calls.map(c=>c.url),[templateUrl,senderUrl]);
assert(good.calls.every(c=>c.init.method==='GET'&&c.init.redirect==='error'&&c.init.cache==='no-store'&&c.init.signal instanceof AbortSignal&&!c.init.body));
assert(good.calls.every(c=>c.init.headers.Authorization==='Basic '+Buffer.from(env.WELMITY_TWILIO_API_KEY_SID+':'+env.WELMITY_TWILIO_API_KEY_SECRET).toString('base64')));
assert.equal(result.account,'verified');assert.equal(result.template,'approved');assert.equal(result.category,'authentication');assert.equal(result.sender,'online');assert.equal(result.senderCheck,'verified');assert.equal(result.requests,2);assert.equal(result.operationsEnabled,false);assert.equal(result.liveDeliveryTested,false);
for(const privatePart of [...Object.values(env).filter(v=>v.startsWith('AC')||v.startsWith('SK')||v.startsWith('HX')||v.startsWith('whatsapp:')||v.startsWith('fake-secret')),sender.sid,'private-id','private.callback.example','secret-template-name','private-error-text',good.calls[0].init.headers.Authorization])assert(!JSON.stringify(result).includes(privatePart));
for(const [status,expected] of [[401,'unauthorized'],[403,'unauthorized'],[404,'not_found'],[429,'rate_limited'],[503,'provider_error'],[400,'unavailable']]){const f=mock([res({error:'secret'},status)]);const r=await whatsappProviderProbe(env,f.fetch);assert.equal(r.account,expected);assert.equal(f.calls.length,1);assert.equal(r.sender,'not_checked');}
for(const [body,expected] of [[{...approval,account_sid:'AC'+'e'.repeat(32)},'account_mismatch'],[{...approval,sid:'HX'+'e'.repeat(32)},'template_mismatch']]){const f=mock([res(body)]);assert.equal((await whatsappProviderProbe(env,f.fetch)).account,expected);assert.equal(f.calls.length,1);}
const wrongSender=mock([res(approval),res({senders:[]})]);assert.equal((await whatsappProviderProbe(env,wrongSender.fetch)).sender,'not_found_on_page');
const offline=mock([res({...approval,whatsapp:{status:'paused',category:'UTILITY'}}),res({senders:[{...sender,status:'OFFLINE'}]})]);const other=await whatsappProviderProbe(env,offline.fetch);assert.equal(other.template,'paused');assert.equal(other.category,'utility');assert.equal(other.sender,'offline');
const strange=mock([res({...approval,whatsapp:{status:'sensitive-text',category:'sensitive-text'}}),res({senders:[{...sender,status:'sensitive-text'}]})]);const sanitized=await whatsappProviderProbe(env,strange.fetch);assert.equal(sanitized.template,'unknown');assert.equal(sanitized.category,'unknown');assert.equal(sanitized.sender,'unknown');assert(!JSON.stringify(sanitized).includes('sensitive-text'));
const deniedSender=mock([res(approval),res({},429)]);assert.equal((await whatsappProviderProbe(env,deniedSender.fetch)).senderCheck,'rate_limited');
const bad=mock([new Response('not JSON')]);assert.equal((await whatsappProviderProbe(env,bad.fetch)).account,'invalid_response');
const oversized=mock([new Response('x'.repeat(300000))]);assert.equal((await whatsappProviderProbe(env,oversized.fetch)).account,'invalid_response');
const fail=mock([new Error('private-provider-url')]);assert.equal((await whatsappProviderProbe(env,fail.fetch)).account,'unavailable');
assert.equal(whatsappProbeQuota(0,0),'allowed');assert.equal(whatsappProbeQuota(1,1),'cooldown');assert.equal(whatsappProbeQuota(0,8),'daily_limit');assert.equal(whatsappProbeQuota(1,0),'unavailable');
const route=fs.readFileSync('src/app/api/welmity-admin/route.ts','utf8');
assert(route.includes("if(m==='whatsapp-provider-probe-status'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');"));
assert(route.includes("if(b.action==='whatsapp-provider-probe')"));assert(route.includes("b.confirmReadOnly!==true"));assert(route.includes("await lock(c);const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');if(!whatsappProviderProbeEnabled())"));
assert(route.includes("await log(c,a.id,'provider_probe_attempt','whatsapp','metadata_only')"));assert(route.includes("const result=await whatsappProviderProbe()"));assert(route.includes("a.id!==reservation"));assert(route.includes("await log(c,a.id,'provider_probe_result','whatsapp',"));
const dashboard=fs.readFileSync('src/app/admin/whatsapp-dashboard.tsx','utf8');assert(dashboard.includes('<WhatsAppReadiness/><WhatsAppProviderProbe/>'));
const webhook=fs.readFileSync('src/app/api/welmity-whatsapp-webhook/route.ts','utf8');assert(webhook.includes('404'));
console.log('PASS: development-only provider probe, strict configuration, two bounded GETs, account/template binding, sender match, approval status, credential redaction, errors, quota, owner/audit guards and unchanged disabled webhook. Mock transport only.');

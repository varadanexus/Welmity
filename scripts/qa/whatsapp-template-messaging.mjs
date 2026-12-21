import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {personalize,validValue,schemaKeys} from '../../src/lib/admin/whatsapp-template-messaging.ts';

export async function acceptMessaging({api,manager,check,db,sql,owner,rec,convo,cdp,js,wait,click,button,wa,viewport,text,pause,screenshots,tmp,phone,account,auth,sender,origin,twilioSignature,confirmGrant,confirmFixed,png}){
 assert(/^waqa_ui_[0-9a-f]{12}$/.test(db)&&origin==='http://localhost:33172');
 const query=s=>sql(db,'set search_path=welmity_admin,public;'+s);
 const post=(b,headers)=>api('',{method:'POST',body:JSON.stringify(b),headers});
 const json=async r=>{const v=await r.json();assert(r.ok,`${r.status} ${v.error}`);return v};
 const call=b=>post(b).then(json);
 const sid='HX2f3162b48fb06cbce726a8fc7a733ccc';
 const purposes=query('select purpose from whatsapp_operational_templates order by purpose').split(/\r?\n/);
 assert.equal(purposes.length,5);
 const contents=[...purposes,'welmity_appointment_confirmation'].map((name,i)=>({account_sid:account,sid:i===5?sid:'HX'+String(i+1).repeat(32),friendly_name:name,language:'en',
  approval_requests:{name,status:'approved',category:'UTILITY',content_type:'twilio/text'},variables:i===5?Object.fromEntries([1,2,3,4,5].map(n=>[n,'SAMPLE'+n])):{},
  types:{'twilio/text':{body:i===5?'Hello {{1}}, your visit with {{2}} at {{3}} is confirmed for {{4}} at {{5}}.':'Your request is confirmed.'}}}));
 const fixture=(mode='ok')=>fs.writeFileSync(path.join(tmp,'fixtures.json'),JSON.stringify({contents,mode}));
 const records=()=>fs.existsSync(path.join(tmp,'mock.jsonl'))?fs.readFileSync(path.join(tmp,'mock.jsonl'),'utf8').trim().split('\n').map(JSON.parse):[];
 const mappings=()=>query('select purpose,content_sid,revision from whatsapp_operational_templates order by purpose');
 query(`set welmity.whatsapp_actor='${owner}';`+purposes.map((purpose,i)=>`update whatsapp_operational_templates set content_sid='${contents[i].sid}',revision=revision+1,updated_at=now(),updated_by='${owner}',provider_verified=true,provider_verified_at=now() where purpose='${purpose}';`).join(''));
 const before=mappings();
 fixture();await json(await manager('sync'));
 const catalogue=await json(await manager());assert.equal(catalogue.items.length,6);
 const t=catalogue.items.find(t=>t.sid===sid);
 check(!t.purpose&&!t.messaging.enabled&&!t.messaging.reason&&catalogue.items.filter(t=>t.purpose).length===5,'six templates, five mappings, ungranted appointment');
 const fields=['Patient name','Doctor name','Hospital name','Appointment date','Appointment time'].map((label,i)=>({key:String(i+1),label,type:['contact','text','text','date','time'][i]}));
 const values={1:'Synthetic Guest',2:'Dr Test',3:'Example Hospital',4:'2027-02-10',5:'14:30'};
 const expected={...values,5:'14:30 IST (UTC+05:30)'};
 const rendered=personalize(contents[5].types['twilio/text'].body,fields,values).rendered;
 assert.equal(personalize('Hello',[],{}).rendered,'Hello');assert.equal(personalize('Hi {{1}}',[fields[0]],{1:'A'}).rendered,'Hi A');
 for(const s of ['{{0}}','{{1}} {{3}}','{{ 1 }}','{x}'])assert.equal(schemaKeys(s),null);
 for(const [type,v] of [['date','2027-02-29'],['time','25:00'],['tel','555'],['email','a@'],['text','{{1}}'],['number','abc'],['text','a\nb']])assert(!validValue(type,v));
 const grant={id:t.id,revision:t.revision,version:0,fields,enabled:true,confirm:true};
 const base={recipientId:rec,conversationId:convo};
 const review={action:'template_review',...base,templateId:t.id,revision:t.revision,version:1,values};
 assert(!(await post({...review,version:0})).ok);
 assert(!(await manager('messaging',{...grant,confirm:false})).ok);
 assert(!(await manager('messaging',{...grant,fields:fields.slice(1)})).ok);
 const input=async(sel,v)=>js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,${JSON.stringify(v)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);
 const openSettings=async enabled=>{
  const row=`[...document.querySelectorAll('tbody tr')].find(r=>r.innerText.toLowerCase().includes('appointment confirmation'))`;
  await wait(`${row}?.innerText.includes('${enabled?'Enabled':'Disabled'} for messaging')`);
  await js(`${row}.querySelectorAll('.wlt-row')[1].click()`);
  await wait(`document.querySelectorAll('.wlt-availability input').length===5`);
 };
 await cdp('Page.navigate',{url:wa+'whatsapp-live-templates'});await openSettings(false);
 for(const f of fields){
  const sel=`.wlt-availability fieldset:nth-of-type(${f.key}) `;
  await input(sel+'input',f.label);await input(sel+'select',f.type);
 }
 const enable=accept=>confirmGrant(accept,'Appointment Confirmation',t.revision);
 const closed=()=>wait(`!document.querySelector('.wlt-availability')`);
 await enable(false);assert.equal(query('select count(*) from wa_template_grants'),'0');
 await enable(true);await closed();
 assert.deepEqual(JSON.parse(query('select fields from wa_template_grants where enabled and version=1')),fields);
 await json(await manager('sync'));assert.equal(before,mappings());
 const opts=()=>call({action:'template_options',...base});
 assert((await opts()).items.find(i=>i.id===t.id).enabled);
 for(const change of [{revision:2},{version:0},{recipientId:randomUUID()},{values:{}},{values:{...values,2:' '}},{values:{...values,6:'extra'}},{values:{...values,5:'99:99'}},{body:'injected'}])assert(!(await post({...review,...change})).ok);
 const send=async()=>{const {requestId,ticket,expires}=await call(review);return {...review,action:'template_send',requestId,ticket,expires,confirm:true}};
 const stale=await send();assert(!(await post({...stale,values:{...values,1:'other'}})).ok);
 for(const change of [{confirm:false},{recipientId:randomUUID()},{conversationId:randomUUID()},{expires:Date.now()-1}])assert.equal((await post({...stale,...change})).status,409);
 const role=query(`select role_id from users where id='${owner}'`),staff=randomUUID();
 query(`insert into roles(id,name,permissions,is_owner) values('${staff}','Messaging fixture staff','{}',false);update users set role_id='${staff}' where id='${owner}'`);
 assert.equal((await post(stale)).status,403);assert.equal((await manager('messaging',grant)).status,403);
 query(`update users set role_id='${role}' where id='${owner}'`);
 const consent=(state,archived)=>query(`update whatsapp_live_recipients set consent_state='${state}',archived=${archived},revision=revision+1,updated_at=now() where id='${rec}'`);
 for(const archived of [false,true]){consent('withdrawn',archived);assert.equal((await post(review)).status,409);assert.equal((await post(stale)).status,409)}
 consent('granted',false);assert.equal((await post(stale)).status,409);
 const revoked=await send();
 await openSettings(true);await button('Disable for messaging');await closed();
 assert.equal((await post(revoked)).status,409);
 await openSettings(false);await enable(true);await closed();review.version=3;
 check(query('select string_agg(enabled::text,\',\' order by version) from wa_template_grants')==='true,false,true','native cancel, enable, disable and re-enable with configured fields');
 assert.equal((await post(revoked)).status,409);
 assert.equal(query('select template_creation_enabled from whatsapp_live_release_control'),'f');
 const current=await send();
 for(const [key,ms,error] of [['review',300001,'Review expired'],['provider',15001,'Provider check expired']]){
  fs.writeFileSync(path.join(tmp,'clock.json'),JSON.stringify({[key]:ms}));
  const r=await post(current);assert.equal(r.status,409);assert((await r.json()).error.startsWith(error));
 }
 fs.writeFileSync(path.join(tmp,'clock.json'),'{}');
 for(const f of fields){const partial={...values};delete partial[f.key];assert.equal((await post({...review,values:partial})).status,409);assert.equal((await post({...review,values:{...values,[f.key]:''}})).status,409)}
 check(true,'unchanged signed ticket expires at simulated +5 min, provider check expires at +15s, no missing/blank sample fallback');
 for(const status of ['pending','paused','disabled','rejected']){
  contents[5].approval_requests.status=status;fixture();assert.equal((await post(current)).status,409);
 }
 contents[5].approval_requests.status='approved';fixture();
 assert.equal(records().length,0);
 assert.equal(query('select count(*) from whatsapp_live_dispatch'),'0');
 check(true,'staff, consent, archived recipient, recipient binding, revocation and independent creation controls');
 check(true,'confirmation, revision, mapping, recipient, field, approval and payload guards');
 const callback=async({b,sid},status)=>{
  const url=b.StatusCallback,form=new URLSearchParams({AccountSid:account,MessageSid:sid,MessageStatus:status,From:sender,To:'whatsapp:'+phone});
  const r=await fetch(origin+new URL(url).pathname+new URL(url).search,{method:'POST',body:form,headers:{'x-twilio-signature':twilioSignature(url,form,auth)}});assert(r.ok);
 };
 const shot=async name=>{
  await pause(300);check(await js(`document.documentElement.scrollWidth<=innerWidth+1&&[...document.querySelectorAll('.wli-chat,dialog[open],.wli-composer')].every(e=>e.scrollWidth<=e.clientWidth+2)`),name+' fit');
  const img=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(screenshots,name+'.png'),Buffer.from(img.data,'base64'));
 };
 // UI and transport assertions follow the same owner session as the controls above.
 await call({action:'save_profile',recipientId:rec,revision:null,profile:{displayName:values[1],country:'',language:'',organization:''}});
 assert.equal((await opts()).name,values[1]);
 await openSettings(true);await shot('manager');
 await cdp('Page.navigate',{url:wa+'whatsapp-live-templates'});await wait(`!!document.querySelector('.wlt tbody tr')`);
 for(const width of [1920,1280,1262,1024,768,390,360,1440]){await viewport(width,width<=390?844:960);await shot('catalogue-'+width)}
 await button('Create Template');await wait(`!!document.querySelector('dialog[aria-label="Template builder"][open]')`);
 for(const width of [1920,1280,1262,1024,768,390,360,1440]){await viewport(width,width<=390?844:960);await shot('builder-'+width)}
 await call({action:'experience',op:'save',title:'QA',shortcut:'/qa',category:'General',content:'How can we help?',shared:false});
 await cdp('Page.navigate',{url:wa+'whatsapp-live-contacts'});await wait(`!!document.querySelector('.wcd-person')&&${text(values[1])}`);
 await button('Recycle Bin');await wait(`!!document.querySelector('dialog.wl-panel[open]')`);await click('.wl-panel header button');
 await cdp('Page.navigate',{url:wa+'whatsapp-inbox&conversationId='+convo});
 await wait(`!!document.querySelector('.wli-new:enabled')&&!!document.querySelector('[aria-label="Record voice message"]:enabled')`);
 await click('.wli-new');await wait(`!!document.querySelector('.wex-row')`);await click('dialog.wex header button');
 await click('[aria-label="Quick replies"]');await wait(text('Insert'));await button('Insert');await wait(`document.querySelector('.wli-composer textarea').value==='How can we help?'`);
 await click('[aria-label="Emoji"]');await wait(`!!document.querySelector('[aria-label="🙂 smile"]')`);await click('[aria-label="🙂 smile"]');await wait(`document.querySelector('.wli-composer textarea').value.includes('🙂')`);
 const unified=`document.querySelectorAll('.wli-composer .wtp-open:enabled').length===1&&document.querySelector('.wtp-open').innerText.trim()==='Templates'&&!document.querySelector('.wli-compose-tabs,.wli-composer select')&&[...document.querySelectorAll('.wli-composer button')].filter(b=>/template|free-form message/i.test(b.innerText+' '+b.title+' '+b.ariaLabel)).length===1`;
 check(await js(`${unified}&&!!document.querySelector('.wli-send:enabled')`),'free-form draft and single Templates action');
 await input('.wli-composer textarea','');
 await js(`(()=>{const d=new DataTransfer();d.items.add(new File([Uint8Array.from(${JSON.stringify([...png])})],'Test.png',{type:'image/png'}));document.querySelector('.wli-composer').dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:d}));})()`);
 await wait(text('Remove attachment'));await button('Remove attachment');
 check(true,'directory, Recycle Bin, New Chat, voice control, quick reply, emoji, attachment selection and removal');
 query(`update whatsapp_live_conversations set last_verified_inbound_at=now()-interval '2 days' where id='${convo}'`);
 await cdp('Page.navigate',{url:wa+'whatsapp-inbox&conversationId='+convo});
 await wait(`!!document.querySelector('.wtp-open:enabled')`);
 for(const width of [1920,1440,1280,1262,1024,768,390,360]){
  await viewport(width,width<=390?844:960);await shot('composer-'+width);
  check(await js(`${unified}&&document.querySelector('.wli-composer textarea').disabled&&document.querySelector('.wli-send').disabled`),'single Templates outside service window '+width);
  await click('.wtp-open');
  await wait(`document.querySelectorAll('.wtp-choice').length===6`);
  assert.equal(await js(`document.querySelectorAll('.wtp-fixed:enabled').length`),5);await shot('combined-'+width);
  await input('.wtp input[type=search]','Appointment Confirmation');await input('.wtp select','utility');
  await wait(`document.querySelectorAll('.wtp-choice').length===1`);await shot('picker-'+width);await click('.wtp-choice');
  await wait(`document.querySelectorAll('.wtp fieldset input').length===5`);
  assert.deepEqual(await js(`[...document.querySelectorAll('.wtp fieldset input')].map(e=>e.value)`),[values[1],'','','','']);
  for(let i=2;i<=5;i++)await input(`.wtp label:nth-child(${i}) input`,values[i]);
  await wait(text(rendered));await shot('form-'+width);await click('.wtp-submit');await wait(text('Send Template'));
  assert(await js(`${text(rendered)}&&${text('₹0.20')}`));await shot('review-'+width);
  if(width!==360){await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',windowsVirtualKeyCode:27});await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',windowsVirtualKeyCode:27});await wait(`!document.querySelector('.wtp')`)}
 }
 await js(`(()=>{const b=document.querySelector('.wtp-submit');b.click();b.click()})()`);
 await wait(`!document.querySelector('.wtp')&&!!document.querySelector('.wli-outbound')`);
 assert.equal(records().length,1);const first=records()[0];
 assert.equal(first.b.ContentSid,sid);assert.deepEqual(JSON.parse(first.b.ContentVariables),expected);
 assert.equal(first.b.To,'whatsapp:'+phone);assert.equal(first.b.From,sender);
 assert.equal(query('select count(*),max(template_estimate),max(provider_status) from whatsapp_live_dispatch'),'1|2000|queued');
 assert.match(query("select body_ciphertext from whatsapp_live_messages where direction='outbound'"),/^v1\.[a-f0-9]{24}\.[a-f0-9]+\.[a-f0-9]{32}$/);
 for(const status of ['delivered','read','read','sent'])await callback(first,status);
 const history=async()=>json(await api('inbox&conversationId='+convo));
 const m=(await history()).messages.at(-1);assert(m.template&&m.text===rendered&&m.providerStatus==='read');
 assert.equal(Number((await json(await api('budget'))).used),2000);
 await wait(`!!document.querySelector('.wli-status-read')`);await shot('read');
 check(true,'exact ContentSid and five variables, one reservation, read after duplicate and out-of-order callbacks');
 for(const limits of ['daily_limit=1,recipient_limit_enabled=false','daily_limit=25,recipient_daily_limit=1,recipient_limit_enabled=true']){
  query(`update whatsapp_live_release_control set ${limits}`);assert.equal((await post(review)).status,409);
 }
 query('update whatsapp_live_release_control set recipient_daily_limit=3');
 const cap=(rev,units)=>query(`set welmity.whatsapp_actor='${owner}';select whatsapp_live_save_budget(date_trunc('month',now() at time zone 'Asia/Kolkata')::date,${rev},${units},2000,1500)`);
 cap(1,2000);assert.equal((await post(review)).status,409);cap(2,1000000);
 assert.equal(records().length,1);assert.equal(query('select count(*) from whatsapp_live_dispatch'),'1');
 check(true,'daily limit, recipient limit and exhausted monthly budget');
 query('update whatsapp_live_release_control set daily_limit_enabled=false,recipient_limit_enabled=false,budget_enabled=false');
 const a=await send(),b=await send();fixture('slow');
 const concurrent=Promise.all([post(a),post(a),post(b)]);
 for(let i=0;i<50&&records().length<2;i++)await pause(100);
 await callback(records()[1],'delivered');assert.equal((await concurrent).filter(r=>r.ok).length,1);
 assert.equal(records().length,2);assert.equal(query("select count(*) from whatsapp_live_dispatch where provider_status='delivered'"),'1');
 assert(!(await post(a)).ok);
 for(const mode of ['reject','rate','timeout']){
  fixture(mode);const request=await send();const v=await call(request);
  assert.equal(v.outcome,mode==='timeout'?'uncertain':'failed');assert(!(await post(request)).ok);
 }
 assert.equal(records().length,5);assert(!(await post(review)).ok);
 assert((await json(await api('dispatch_review'))).items.some(x=>x.purpose==='approved_template'&&x.outcome==='uncertain'));
 await callback(records().at(-1),'delivered');await call(review);
 assert.equal(Number((await json(await api('budget'))).used),10000);
 check(true,'cross-tab, early callback, rejection, rate limit, timeout and delayed reconciliation without double accounting');
 for(const flag of ['master_enabled','outbound_enabled','template_enabled']){
  query(`update whatsapp_live_release_control set ${flag}=false`);assert(!(await post(review)).ok);query(`update whatsapp_live_release_control set ${flag}=true`);
 }
 const prior=await send();
 query('update whatsapp_live_templates set seen_at=now()-interval \'25 hours\'');assert.equal((await post(prior)).status,409);
 contents[0].approval_requests.category='AUTHENTICATION';contents[1].approval_requests.category='MARKETING';contents[5].types['twilio/text'].body+=' Updated.';
 fixture();await json(await manager('sync'));const items=(await opts()).items;assert.equal(items.length,5);assert(items.find(i=>i.category==='marketing').reason);assert(!items.find(i=>i.id===t.id).enabled);
 assert.equal((await post(prior)).status,409);assert(!(await post(review)).ok);assert.equal(before,mappings());
 check(true,'controls, stale catalogue, Marketing, authentication isolation and revision invalidation');
 // Restore original synthetic approvals before testing the independent operational channel.
 contents[0].approval_requests.category=contents[1].approval_requests.category='UTILITY';fixture();await json(await manager('sync'));
 for(const [i,purpose] of purposes.entries()){
  const legacy={action:'send',requestId:randomUUID(),recipientId:rec,purpose};
  if(i===0){
   assert.equal((await post({...legacy,mappingRevision:-1})).status,409);
   await wait(`!!document.querySelector('.wtp-open:enabled')`);await click('.wtp-open');
   await wait(`document.querySelectorAll('.wtp-fixed:enabled').length===5`);
   await confirmFixed(false,purpose,values[1]);assert.equal(records().length,5);
   await confirmFixed(true,purpose,values[1]);await wait(`!document.querySelector('.wtp')&&!!document.querySelector('.wtp-open:enabled')`);
   legacy.requestId=query(`select request_id from whatsapp_live_dispatch where purpose='${purpose}' and provider_status='queued'`);
   assert.match(legacy.requestId,/^[a-f0-9-]{36}$/);check(true,'fixed browser cancellation, stale revision denial and confirmed dispatch');
  }
  assert.equal((await call(legacy)).providerStatus,'queued');assert.equal((await call(legacy)).replayed,true);
  assert.equal(records().length,6+i);assert.equal(records()[5+i].b.ContentSid,contents[i].sid);
  assert.equal(records()[5+i].b.ContentVariables,undefined);
 }
 assert.equal(before,mappings());check(true,'five mapped operational dispatches and idempotent replay without dynamic variables');
 await viewport(390,640);await wait(`document.querySelectorAll('.wli-outbound').length>=5`);
 await wait(`(()=>{const e=document.querySelector('.wli-stream');if(e.scrollHeight<=e.clientHeight)return false;e.scrollTop=0;return e.scrollTop===0})()`);
 await js(`document.querySelector('.wli-stream').scrollTop=10000`);await wait(`document.querySelector('.wli-stream').scrollTop>0`);
 check(true,'conversation scrolls through existing history');
 const evidence=async()=>[query('select count(*),sum(template_estimate),count(callback_correlation_digest) from whatsapp_live_dispatch'),(await json(await api('budget'))).used];
 const initial=await evidence(),aged=new URL(records()[1].b.StatusCallback).searchParams.get('request');
 assert.match(aged,/^[a-f0-9-]{36}$/);
 query(`update whatsapp_live_messages set created_at=now()-make_interval(days=>(select retention_days+1 from whatsapp_live_inbox_control)) where dispatch_request_id='${aged}'`);
 assert.equal((await history()).messages.filter(m=>m.text===rendered).length,4);
 const removed=query(`begin;set local welmity.whatsapp_actor='${owner}';
  update whatsapp_live_release_control set inbound_enabled=false,outbound_enabled=false,real_contacts_enabled=false;
  update whatsapp_live_callback_control set inbound_enabled=false,status_enabled=false;
  update whatsapp_live_inbox_control set enabled=false,freeform_enabled=false,retention_manual_allowed=true;
  select whatsapp_live_execute_retention('${randomUUID()}',retention_revision,now()-make_interval(hours=>retention_days*24),1,'REMOVE EXPIRED CONTENT') from whatsapp_live_inbox_control;
  update whatsapp_live_inbox_control set enabled=true,freeform_enabled=true,retention_manual_allowed=false;
  update whatsapp_live_callback_control set inbound_enabled=true,status_enabled=true;
  update whatsapp_live_release_control set inbound_enabled=true,outbound_enabled=true,real_contacts_enabled=true;commit;`);
 assert.equal(removed,'1');await callback(records()[1],'read');
 const gone=()=>query(`select count(*) from whatsapp_live_messages m join whatsapp_live_dispatch d on d.request_id=m.dispatch_request_id where d.request_id='${aged}' and m.content_removed_at is not null and m.body_ciphertext is null and m.key_fingerprint is null and d.provider_status='read'`);
 assert.equal(gone(),'1');assert.deepEqual(await evidence(),initial);
 await call({action:'lifecycle',op:'clear',ids:[convo],reason:'privacy',confirm:'DELETE 1'});
 await callback(records()[4],'read');assert.equal(gone(),'1');
 assert.equal(query(`select count(*) from whatsapp_live_messages where conversation_id='${convo}' and recycled is null and content_removed_at is null`),'0');
 assert.equal(query(`select provider_status from whatsapp_live_dispatch where provider_message_sid='${records()[4].sid}'`),'read');
 assert.deepEqual(await evidence(),initial);check(true,'dynamic expiry, confirmed retention removal, clearing and late receipts preserve accounting without resurrection');
}
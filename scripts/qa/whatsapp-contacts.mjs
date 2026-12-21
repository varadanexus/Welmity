import fs from 'node:fs';
import path from 'node:path';
import {randomUUID,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
export async function acceptContacts({png,pdf,api,check,db,sql,owner,rec,convo,phone,sender,account,auth,origin,twilioSignature,cdp,js,wait,click,button,wa,viewport,text,pause,screenshots,tmp,sealInboxText}){
 assert(/^waqa_ui_[0-9a-f]{12}$/.test(db)&&origin==='http://localhost:33172');
 const post=(body,headers)=>api('',{method:'POST',body:JSON.stringify(body),headers});
 const call=async(body)=>{const r=await post(body);if(!r.ok)throw Error(body.action+' '+r.status+' '+(await r.json()).error);return r.json();};
 const profile=async id=>(await call({action:'contact',recipientId:id})).item;
 const inbox=async id=>{const r=await api('inbox'+(id?'&conversationId='+id:''));assert.equal(r.status,200);return r.json();};
 const incoming=async(number,Body,ProfileName='',sid='SM'+randomBytes(16).toString('hex'))=>{
  const url='https://phase-b.invalid/api/welmity-whatsapp-webhook';
  const form=new URLSearchParams({AccountSid:account,MessageSid:sid,From:'whatsapp:'+number,To:sender,Body,ProfileName,NumMedia:'0'});
  const res=await fetch(origin+new URL(url).pathname,{method:'POST',body:form,headers:{'x-twilio-signature':twilioSignature(url,form,auth)}});assert.equal(res.status,200);
 };
 const shot=async name=>{await pause(400);check(await js('document.documentElement.scrollWidth<=innerWidth+1 && [...document.querySelectorAll(".wli-layout,.wli-chat,.wcd-card,dialog[open]")].every(e=>e.scrollWidth<=e.clientWidth+2)'),name+' no overflow');
  const img=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(screenshots,name+'.png'),Buffer.from(img.data,'base64'));};
 const navigate=async page=>{await cdp('Page.navigate',{url:wa+page});await pause(450);};
 const input=(selector,value)=>js(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);
 sql(db,'update welmity_admin.whatsapp_live_inbox_control set unknown_capture_enabled=true where singleton;');
 const anon={cookie:''};
 for(const action of ['contact','save_contact','contacts'])check((await post({action,recipientId:rec},anon)).status===401,'anonymous '+action+' rejected');
 const read={action:'contact',recipientId:rec};
 check((await post(read,{origin:'https://invalid.invalid'})).status===403,'cross-origin profile read rejected');
 const initial=await profile(rec);check(initial.phone===phone&&!initial.name,'authorized unnamed recipient');
 const staff=randomUUID();sql(db,`insert into welmity_admin.roles(id,name,permissions,is_owner) values('${staff}','QA limited','{}',false);update welmity_admin.users set role_id='${staff}' where id='${owner}';`);
 try{
  for(const action of ['contact','save_contact','lifecycle']){const r=await post({...read,action,op:'export',scope:'all',format:'csv',fields:['phone']});check(r.status===403&&!(await r.text()).includes(phone),'non-owner '+action+' denied');}
  check((await api('inbox')).status===403,'non-owner inbox denied');
 }finally{sql(db,`update welmity_admin.users set role_id=(select id from welmity_admin.roles where is_owner limit 1) where id='${owner}';`);}
 const save={action:'save_contact',recipientId:rec,phone,category:'general',displayName:'Mira Ellis',firstName:'Mira',lastName:'Ellis',country:'India',email:'mira@example.invalid',tags:'Coordination, North',notes:'Synthetic note',revision:initial.revision,profileRevision:null};
 check((await call(save)).ok,'edit legacy profile');check((await post(save)).status===409,'stale edit blocked');
 const unknown='+999999997';await incoming(unknown,'Can I confirm the meeting time?','River Desk');
 const threads=(await inbox()).conversations, unsaved=threads.find(c=>c.phone===unknown);
 check(threads.length===2&&unsaved?.unknown_id&&unsaved.provider==='River Desk'&&!unsaved.recipient_id&&unsaved.unread_count===1&&threads.some(t=>t.name==='Mira Ellis'),'both identities, unverified name and unread state');
 check(!/ciphertext|phone_digest|Synthetic note|mira@example/.test(JSON.stringify(threads)),'minimal inbox projection');
 const add={action:'save_contact',phone:unknown,displayName:'Avery Lane',category:'partner'};
 check((await call(add)).conversationId===unsaved.id,'duplicate unsaved directed to existing thread');
 const convert={...add,unknownId:unsaved.unknown_id,unknownRevision:unsaved.unknown_revision,conversationId:unsaved.id};
 check((await post(convert)).status===409,'review confirmation required');
 check((await post({...convert,confirm:true,phone:'+999999996'})).status===409,'identity substitution denied');
 const first=(await inbox(unsaved.id)).messages[0];
 const race=await Promise.all([post({...convert,confirm:true}),post({...convert,confirm:true})]);const results=await Promise.all(race.map(r=>r.json()));
 check(results.filter(r=>r.ok).length===1,'concurrent conversion creates one recipient');
 const rid=results.find(r=>r.ok).recipientId;
 const after=await inbox(unsaved.id);check(after.messages[0].id===first.id&&after.conversations.some(t=>t.id===unsaved.id&&t.recipient_id===rid&&t.name==='Avery Lane'&&t.consent_state==='not_recorded'&&!t.service_window_open),'conversion preserves message and thread without consent');
 check(sql(db,fs.readFileSync(new URL('./whatsapp-contacts.sql',import.meta.url),'utf8'))==='CONTACT_SQL_COMPLETE','CONTACT_SQL_COMPLETE');
 check((await call({...add,phone:'+999 999-997'})).existing===rid,'normalized duplicate blocked');
 const decision={action:'consent',recipientId:rid,source:'written_consent',state:'granted',revision:(await profile(rid)).revision};
 check((await post(decision)).status===400,'missing evidence rejected');
 const evidence={...decision,confirm:true,evidence:'QA-REF-001',obtained:'2025-01-01'};
 check((await call(evidence)).ok,'explicit evidence recorded');
 check((await call({...evidence,state:'withdrawn',revision:(await profile(rid)).revision})).ok,'consent withdrawn');
 check((await post({action:'send_freeform',requestId:randomUUID(),recipientId:rid,text:'Blocked'})).status===409,'withdrawal blocks dispatch');
 for(const action of ['archive_contact','restore_contact']){await call({action,recipientId:rid,revision:(await profile(rid)).revision,confirm:true});check((await profile(rid)).archived===(action==='archive_contact'),action);}
 for(const status of ['archived','open']){const row=(await inbox()).conversations.find(t=>t.id===unsaved.id);await call({action:'manage_conversation',conversationId:row.id,revision:row.revision,operation:'status',status});check((await inbox()).conversations.find(t=>t.id===row.id).status===status,'thread '+status);}
 const key=randomUUID();sql(db,`insert into welmity_admin.directory_business_contacts(id,name,category,phone) values('${key}','North Studio','business','+999999993');`);
 const partner={...add,phone:'+999999993',displayName:'Studio desk'};
 const matches=(await call(partner)).matches;check(matches?.[0].key==='standalone:'+key,'exact match offered without merge');
 const linked=await profile((await call({...partner,directoryKey:matches[0].key})).recipientId);check(linked.name==='North Studio'&&linked.consent==='not_recorded','directory link no consent inheritance');
 check((await call({action:'contacts',query:'North',filter:'granted'})).items.length===1,'directory tag and consent search');
 check(sql(db,'select count(*) from welmity_admin.whatsapp_live_dispatch;')==='0','no reservation or submission on contact actions');
 await incoming('+999999995','Please share the agenda.','Alex QA');
 const seed=message=>{const sid='SM'+randomBytes(16).toString('hex'),s=sealInboxText(sid,message);return `insert into welmity_admin.whatsapp_live_messages(conversation_id,direction,body_ciphertext,key_fingerprint,occurred_at,provider_message_sid) values('${convo}','inbound','${s.ciphertext}','${s.fingerprint}',clock_timestamp(),'${sid}');`;};
 sql(db,Array.from({length:24},(_,i)=>seed(['Could we move the call to Friday?','The updated schedule works for our team.','Thank you for the update.','Looking forward to the workshop.'][i%4])).join('\n'));
 await navigate('whatsapp-inbox');await wait(text('Mira Ellis'));await wait(text('Alex QA'));await shot('01-unified-inbox');
 await input('[aria-label="Conversation filter"]','unsaved');await wait(`document.querySelectorAll('.wli-contact').length===1`);
 await click('.wli-contact');await wait(text('Replies unavailable'));check(await js('!document.querySelector(".wli-send")'),'no unsaved composer');await click('[aria-label="Conversation actions"]');await button('Add to Contacts');await wait(`document.querySelector('[name=phone]')?.value==='+999999995'`);
 await input('[name=firstName]','Alex');await input('[name=lastName]','Reed');await click('[name=review]');await shot('02-convert-sender');await button('Save Contact');await wait(`document.querySelector('.wli-chat-header h2')?.textContent==='Alex Reed'`);check(await js(text('Please share the agenda.')),'conversion updates active chat in place');
 await input('[aria-label="Search conversations"]','North');await wait(`document.querySelectorAll('.wli-contact').length===1`);await click('.wli-contact');await wait(`document.querySelector('.wli-chat-header h2')?.textContent==='Mira Ellis'`);await input('[aria-label="Search conversations"]','');await shot('03-active-chat');
 await click('[aria-label="Conversation actions"]');await click('.wli-settings-toggle');await wait(text('Synthetic note'));await shot('04-contact-details');await click('[aria-label="Close customer details"]');
 const scroll='document.querySelector(".wli-stream")';await js(`${scroll}.scrollTop=32`);await pause(400);sql(db,seed('New while reading'));await wait(`!!document.querySelector('.wli-jump')`);check(await js(`Math.abs(${scroll}.scrollTop-32)<3 && document.querySelector('.wli-send').getBoundingClientRect().bottom<=innerHeight`),'poll preserves scroll and composer');
 await click('.wli-jump');sql(db,seed('Follow latest'));await wait(`${scroll}.innerText.includes('Follow latest')`);check(await js(`${scroll}.scrollHeight-${scroll}.clientHeight-${scroll}.scrollTop<5`),'poll follows latest');
 for(const [digit,mime,bytes] of [['b','image/png',png],['a','application/pdf',pdf]]){
  const url='https://phase-b.invalid/api/welmity-whatsapp-webhook',sid='SM'+randomBytes(16).toString('hex'),media='ME'+digit.repeat(32);
  const form=new URLSearchParams({AccountSid:account,MessageSid:sid,From:'whatsapp:'+phone,To:sender,Body:'Workshop file',NumMedia:'1',MediaContentType0:mime,MediaUrl0:`https://api.twilio.com/2010-04-01/Accounts/${account}/Messages/${sid}/Media/${media}`});
  const r=await fetch(origin+new URL(url).pathname,{method:'POST',body:form,headers:{'x-twilio-signature':twilioSignature(url,form,auth)}});assert.equal(r.status,200);
  let id;for(let t=0;t<30&&!id;t++){await pause(350);id=sql(db,`select id from welmity_admin.whatsapp_live_attachments where media_sid='${media}' and state='ready';`);}
  assert(id,'mock storage '+mime);
  const res=await api('attachment&attachmentId='+id);check(res.ok&&Buffer.from(await res.arrayBuffer()).equals(bytes),'authenticated download '+mime);
  if(digit==='b'){
   await wait(text('View image'));await button('View image');await wait(`document.querySelector('.wli-attachment img')?.naturalWidth>0`);check(true,'browser image preview');await button('Hide image');
  }else{
   await wait(text('PDF document'));await button('Preview');await wait(`!!document.querySelector('.wli-pdf-modal canvas')`);check(true,'browser PDF canvas');await click('.wli-pdf-modal header button:last-child');
  }
 }
 await viewport(850,950);await shot('05-tablet');await viewport(390,844);await shot('06-mobile-chat');await click('.wli-back');await wait(`document.querySelector('.wli-sidebar').offsetWidth>0`);await shot('07-mobile-inbox');
 await viewport(1440,1024);await navigate('whatsapp-live-contacts');await wait(`!!document.querySelector('.wcd-person')`);
 for(const width of [1920,1280,1262,1024,768,390,360,1440]){await viewport(width,width<=390?844:960);await shot('08-directory-'+width)}
 await click('.wcd-primary');await wait(text('Preferred display name'));await shot('09-add-contact');await click('.wcd-drawer header button');
 await input('[aria-label="Search contacts"]','Mira');await wait(`document.querySelectorAll('.wcd-person').length===1`);await click('.wcd-person');await wait(text('Consent & Permissions'));await shot('10-contact-profile');await button('Consent & Permissions');await wait(text('Withdraw Consent'));await shot('11-consent');await button('Communication History');await wait(text('Follow latest'));await button('Notes & Activity');await wait(text('Synthetic note'));await button('Edit Contact');await wait(text('Preferred display name'));await input('[name=displayName]','Mira Park');await button('Save Contact');await wait(`document.querySelector('.wcd-identity')?.innerText.includes('Mira Park')`);check(true,'profile edit saved');
 await viewport(390,844);await shot('12-mobile-profile');await click('.wcd-drawer header button');await shot('13-mobile-directory');
 await viewport(1440,1024);await navigate('whatsapp-live-contacts');await wait(`!!document.querySelector('.wcd-person')`);
 check(await js(`!document.querySelector('.wl-check')`),'Default directory has no checkboxes');await button('Select');
 const life=(op,ids=[],extra={})=>call({action:'lifecycle',op,ids,confirm:'DELETE '+ids.length,reason:'housekeeping',...extra});
 const deny=async(op,ids,extra={})=>{const res=await post({action:'lifecycle',op,ids,confirm:'DELETE '+ids.length,reason:'housekeeping',...extra});check([400,403,409].includes(res.status),'denied '+op+' '+res.status);};
 const close=()=>click('.wl-panel header button');
 const download=async(format)=>{
  await wait(`!!document.querySelector('.wl-panel select')`);
  await js(`(()=>{window.saved=null;window.originalObjectURL??=URL.createObjectURL.bind(URL);URL.createObjectURL=blob=>{window.downloadBlob=blob;return window.originalObjectURL(blob)};HTMLAnchorElement.prototype.click=async function(){const bytes=new Uint8Array(await window.downloadBlob.arrayBuffer());window.saved={name:this.download,size:bytes.length,prefix:Array.from(bytes.slice(0,5)),text:new TextDecoder().decode(bytes.slice(0,8000))};};const el=document.querySelector('.wl-panel select');el.value='${format}';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await click('.wl-panel .wl-main');await wait(`!!(window.saved||document.querySelector('.wl-panel [role=alert]'))`);const f=await js('window.saved');assert(f,format+' '+await js(`document.querySelector('.wl-panel [role=alert]')?.innerText`));check(f.name.endsWith('.'+format)&&f.size>40,format+' browser download');return f;
 };
 await button('Export');await button('Preview export');await wait(`!!document.querySelector('.wl-panel section b')`);check(await js(`parseInt(document.querySelector('.wl-panel section b').textContent)===document.querySelectorAll('.wcd-person').length`),'preview count');await shot('14-export');
 const sheet=await download('xlsx');check(sheet.text.includes('inlineStr')&&sheet.text.includes('Mira Park'),'xlsx string cells');
 await wait(`!!document.querySelector('.wl-check')`);await click('.wl-check');await shot('15-selection');await button('Delete');await wait(`!!document.querySelector('.wl-panel fieldset small')`);await shot('16-delete');await close();
 await button('Export');const csv=await download('csv');check(csv.text.includes("'+"),'CSV phone protected');
 await button('Export');const card=await download('vcf');check(card.text.includes('BEGIN:VCARD')&&card.text.includes('TEL;TYPE=CELL:+'),'vCard');
 const subset={format:'csv',fields:['name','phone'],scope:'selected'};
 check((await life('export',[rid],subset)).rows[0].name==='Avery Lane','individual scope');
 check((await life('export',[rec,rid],subset)).count===2,'bulk scope');
 const filtered=await life('export',[],{...subset,scope:'filtered',filter:'all',query:'Mira'});check(filtered.count===1&&!JSON.stringify(filtered).includes('Synthetic note'),'filtered and notes omitted');
 await deny('export',[rid],{...subset,fields:['phone_digest']});
 await navigate('whatsapp-inbox');await wait(text('Mira Park'));await input('[aria-label="Search conversations"]','Mira');await wait(`document.querySelectorAll('.wli-contact').length===1`);await click('.wli-contact');
 const menu=async()=>{
  await wait(`!!document.querySelector('[aria-label="Conversation actions"]')`);
  await click('[aria-label="Conversation actions"]');
  // Export completion can precede the Inbox reload that restores message actions.
  await wait(`[...document.querySelectorAll('button:enabled')].some(e=>e.textContent.trim()==='Select messages'&&e.offsetWidth)`);
 };
 await menu();await button('Export chat');await shot('17-chat-export');const report=await download('pdf');check(report.text.startsWith('%PDF-'),'PDF header');
 for(const fmt of ['txt','json','zip']){await menu();await button('Export chat');const f=await download(fmt);check(fmt==='zip'?f.text.includes('Conversation.pdf'):f.text.includes('Mira Park'),fmt+' content');}
 await menu();await button('Select messages');await wait(`!!document.querySelector('.wli-bubble .wl-check')`);await js(`[...document.querySelectorAll('.wli-bubble .wl-check')].at(-1).click()`);await shot('18-message-selection');await button('Cancel selection');
 const chatConfig={chat:convo,format:'zip',scope:'entire',attachments:true,details:true};
 const bundle=await life('export',[],chatConfig);check(bundle.files.some(f=>f.bytes===png.toString('base64'))&&bundle.files.some(f=>f.bytes===pdf.toString('base64'))&&!JSON.stringify(bundle).includes('drive_id'),'ZIP authorized bytes, safe manifest');
 const single=(await inbox(convo)).messages[0].id;
 await deny('export',[first.id],{...chatConfig,scope:'selected'});
 check((await life('export',[single],{...chatConfig,scope:'selected'})).count===1,'one selected');
 const today=new Date().toISOString().slice(0,10);check((await life('export',[],{...chatConfig,scope:'range',from:today,to:today})).count>0,'date range');
 const accounting=()=>sql(db,`select jsonb_agg(d order by request_id) from welmity_admin.whatsapp_live_dispatch d;`);
 const before=accounting();const bin=async()=> (await life('bin')).items;
 await life('messages',[single],{chat:convo});check(!(await inbox(convo)).messages.some(m=>m.id===single),'message hidden');
 await menu();await button('Details');await viewport(1440,1024);await navigate('whatsapp-live-contacts');await wait(text('Recycle Bin'));await button('Recycle Bin');await wait(`!!document.querySelector('.wl-item input')`);await shot('19-bin');await click('.wl-item input');await button('Permanently delete');await shot('20-permanent');
 await input('.wl-panel input[autocomplete="off"]','DELETE 1');check(await js(`document.querySelector('.wl-panel .wl-danger').disabled && document.querySelector('.wl-panel').innerText.includes('independent compliance clearance')`),'confirmation alone cannot enable permanent deletion');await close();
 const bucket=(await bin())[0].id;await deny('purge',[bucket]);await life('restore',[bucket]);check((await inbox(convo)).messages.some(m=>m.id===single),'message recovered');
 await life('clear',[convo]);check((await inbox(convo)).messages.length===0,'clear chat');await life('restore',[(await bin())[0].id]);
 await life('remove',[rid,linked.id]);check((await inbox(unsaved.id)).conversations.some(t=>t.id===unsaved.id&&t.unknown_id&&!t.recipient_id&&!t.name),'removed contact unsaved');
 check(sql(db,`select count(*) from welmity_admin.directory_business_contacts where id='${key}';`)==='1','shared identity retained');
 await life('restore',(await bin()).map(i=>i.id));check((await profile(rid)).consent==='withdrawn','consent retained');
 await life('remove_chat',[rid]);check(!(await inbox()).conversations.some(t=>t.id===unsaved.id),'contact and chat hidden');
 const oldSid=sql(db,`select provider_message_sid from welmity_admin.whatsapp_live_messages where id='${first.id}';`);
 await incoming(unknown,'Can I confirm the meeting time?','River Desk',oldSid);
 check(!(await inbox()).conversations.some(t=>t.id===unsaved.id),'signed replay stays hidden');
 await incoming(unknown,'New after withdrawal');check(!(await inbox()).conversations.some(t=>t.id===unsaved.id),'withdrawn sender cannot reopen deleted chat');
 await life('restore',(await bin()).map(i=>i.id));check((await inbox(unsaved.id)).messages.some(m=>m.id===first.id),'old message recovered only on request');
 await life('chat',[convo]);check(!(await inbox()).conversations.some(t=>t.id===convo),'consented conversation hidden');
 await incoming(phone,'New after deletion');const reopened=(await inbox(convo)).messages;
 check(reopened.length===1&&reopened[0].id!==single,'eligible inbound reopens without history');
 await life('restore',(await bin()).map(i=>i.id));check((await inbox(convo)).messages.some(m=>m.id===single),'reopened thread history restored on request');
 check(accounting()===before,'dispatch accounting unchanged');
 await life('period',[],{days:21});check((await life('bin')).days===21,'owner recovery period');
 await life('archive',[rid,linked.id]);await life('unarchive',[rid,linked.id]);check(!(await profile(rid)).archived,'bulk archive and restore');
 await life('remove',[linked.id]);const shared=(await bin())[0].id;
 const expire=id=>sql(db,`update welmity_admin.wa_recovery set expires=now()-interval '1 minute' where id='${id}';insert into welmity_admin.wa_clearance(item,approved_until,dispute,retain_until) values('${id}',now()+interval '10 minutes',false,now());`);
 const release=id=>sql(db,`update welmity_admin.wa_clearance set legal_hold=false where item='${id}';`);
 expire(shared);release(shared);await deny('purge',[shared]);check(sql(db,`select count(*) from welmity_admin.directory_business_contacts where id='${key}';`)==='1','linked purge blocked');
 await life('remove',[rid]);const profileBin=(await bin())[0].id;
 check(sql(db,`select not has_any_column_privilege('welmity_admin_runtime','welmity_admin.wa_clearance','INSERT,UPDATE') and not has_table_privilege('welmity_admin_runtime','welmity_admin.wa_clearance','DELETE,TRUNCATE')`)==='t','runtime has no clearance write privileges');
 const blocked=async reason=>{
  const res=await post({action:'lifecycle',op:'purge',ids:[profileBin],confirm:'DELETE 1',reason:'housekeeping'});
  check(res.status===409&&sql(db,`select state='recoverable' and exists(select from welmity_admin.whatsapp_live_recipients where recycled='${profileBin}' and details_ciphertext is not null) from welmity_admin.wa_recovery where id='${profileBin}'`)==='t','fresh owner blocked: '+reason);
 };
 sql(db,`update welmity_admin.wa_recovery set expires=now()-interval '1 minute' where id='${profileBin}'`);
 await blocked('missing clearance');expire(profileBin);await deny('restore',[profileBin]);await blocked('legal hold');
 for(const [reason,assignment] of [['expired clearance',"legal_hold=false,approved_until=now()-interval '1 minute'"],['dispute',"approved_until=now()+interval '10 minutes',dispute=true"],['mandatory retention',"dispute=false,retain_until=now()+interval '1 day'"]]){
  sql(db,`update welmity_admin.wa_clearance set ${assignment} where item='${profileBin}'`);await blocked(reason);
 }
 sql(db,`update welmity_admin.wa_clearance set retain_until=now() where item='${profileBin}'`);
 await deny('purge',[profileBin],{confirm:'DELETE 2'});
 sql(db,`update welmity_admin.sessions set created_at=now()-interval '12 minutes' where user_id='${owner}';`);await deny('purge',[profileBin]);
 sql(db,`update welmity_admin.sessions set created_at=now() where user_id='${owner}';`);
 await life('purge',[profileBin]);check(sql(db,`select details_ciphertext is null and not exists(select from welmity_admin.whatsapp_live_customer_profiles where recipient_id='${rid}') and exists(select from welmity_admin.whatsapp_live_recipient_consent_events where recipient_id='${rid}') from welmity_admin.whatsapp_live_recipients where id='${rid}';`)==='t','cleared profile removed; consent retained');
 check(sql(db,`select count(*)>10 and not bool_or(to_jsonb(a)::text like '%Mira%') from welmity_admin.wa_lifecycle_audit a;`)==='t','audit sanitized');
 const assets=sql(db,`select a.id from welmity_admin.whatsapp_live_attachments a join welmity_admin.whatsapp_live_messages m on m.id=a.message_id where m.conversation_id='${convo}' order by a.id;`).split(/\r?\n/);assert.equal(assets.length,2);
 await life('clear',[convo]);const mediaBin=(await bin())[0].id;
 check((await api('attachment&attachmentId='+assets[0])).status===404,'recycled attachment denied');
 expire(mediaBin);release(mediaBin);await life('purge',[mediaBin]);
 check((await bin()).find(i=>i.id===mediaBin).state==='restricted','restricted until maintenance');
 // Synthetic maintenance only. The existing manual wrapper still checks every DB gate.
 const maintenance=sql(db,`begin;set local search_path=welmity_admin,pg_catalog;
 set local welmity.whatsapp_actor='${owner}';
 insert into whatsapp_outbound_uploads(id,conversation_id,actor_id,mime,size_bytes,source_sha,drive_id)
 select gen_random_uuid(),'${convo}','${owner}',mime,size_bytes,repeat('a',64),drive_id from whatsapp_live_attachments where id='${assets[0]}';
 update whatsapp_live_messages set created_at=now()-interval '450 days' where recycled='${mediaBin}';
 update whatsapp_live_release_control set outbound_enabled=false,inbound_enabled=false,real_contacts_enabled=false;
 update whatsapp_live_callback_control set inbound_enabled=false,status_enabled=false;
 update whatsapp_live_inbox_control set enabled=false,freeform_enabled=false,retention_manual_allowed=true;
 do $$ declare expected int; n int; begin
 select count(*) into expected from wa_retention_inventory() where created_at<now()-interval '400 days';
 select whatsapp_live_execute_retention(gen_random_uuid(),retention_revision,clock_timestamp()-make_interval(days=>retention_days)-interval '1 second',expected,'REMOVE EXPIRED CONTENT') into n from whatsapp_live_inbox_control;
 if n<>expected or n<2 then raise exception 'Incomplete removal';end if;end $$;
 select (select state='shared' from wa_storage_queue where attachment='${assets[0]}') and (select state='pending approval' from wa_storage_queue where attachment='${assets[1]}') and not exists(select from whatsapp_live_attachments where wrapped_key is not null);rollback;`);
 check(maintenance==='t','shared reference protected; access keys revoked; external cleanup pending, no Drive trash');
 check(!/Mira Ellis|Avery Lane|Synthetic note|QA-REF-001|999999995|999999998|mira@example/.test(fs.readFileSync(path.join(tmp,'next.log'),'utf8')),'synthetic contact canaries absent from server log');
}

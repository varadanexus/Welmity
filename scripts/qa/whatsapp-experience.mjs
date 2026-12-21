import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export async function acceptExperience({api,check,db,sql,owner,rec,convo,cdp,js,wait,click,button,wa,viewport,text,pause,screenshots,png,pdf,account,auth,sender,origin,twilioSignature}){
 assert(/^waqa_ui_[0-9a-f]{12}$/.test(db)&&origin==='http://localhost:33172');
 const post=(b,headers)=>api('',{method:'POST',body:JSON.stringify(b),headers});
 const call=async b=>{const r=await post(b),v=await r.json();assert(r.ok&&v.ok,`${b.action} ${r.status}: ${v.error}`);return v;};
 const experience=(op,fields={})=>call({...fields,action:'experience',op});
 const read=async id=>{const r=await api('inbox&conversationId='+id);assert(r.ok,'inbox '+r.status);return r.json();};
 const shot=async name=>{
  await pause(350);check(await js(`document.documentElement.scrollWidth<=innerWidth+1&&[...document.querySelectorAll('.wli-chat,dialog[open]')].every(e=>e.scrollWidth<=e.clientWidth+2)`),name+' fit');
  const img=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(screenshots,name+'.png'),Buffer.from(img.data,'base64'));
 };
 const input=(sel,value)=>js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
 const snap=await read(convo),m=snap.messages[0];assert(snap.advanced&&m.text);
 check((await post({action:'experience',op:'list'},{cookie:''})).status===401,'anonymous quick replies denied');
 const number='+999999993';
 const rid=(await call({action:'save_contact',phone:number,displayName:'Sample Recipient',category:'general'})).recipientId;
 const profile=()=>call({action:'contact',recipientId:rid});
 await call({action:'consent',recipientId:rid,source:'written_consent',state:'granted',revision:(await profile()).item.revision,confirm:true,evidence:'QA-REF-001',obtained:'2025-01-01'});
 const url='https://phase-b.invalid/api/welmity-whatsapp-webhook';
 const form=new URLSearchParams({AccountSid:account,MessageSid:'SM'+'8'.repeat(32),From:'whatsapp:'+number,To:sender,Body:'Test message',NumMedia:'0'});
 const response=await fetch(origin+new URL(url).pathname,{method:'POST',body:form,headers:{'x-twilio-signature':twilioSignature(url,form,auth)}});assert(response.ok);
 const dest=(await profile()).item.conversationId;assert(dest&&dest!==convo);
 const closed=await post({action:'send_freeform',recipientId:rid,requestId:randomUUID(),sourceChat:convo,forwardId:m.id,text:m.text});
 check(closed.status===409&&(await closed.json()).error.includes('Service window closed'),'unverified inbound cannot authorize forwarding');
 sql(db,`update welmity_admin.whatsapp_live_conversations set last_verified_inbound_at=last_inbound_at,last_verified_inbound_sid='${form.get('MessageSid')}' where id='${dest}'`);
 for(const kind of ['star','pin','mute','browser','sound']){
  const fields={kind,target:kind==='star'?m.id:convo,conversationId:convo};
  await experience('preference',{...fields,enabled:true});
  const result=await read(convo);assert(kind==='star'?result.messages[0].starred:result.preferences.some(p=>p.kind===kind));
  if(kind!=='star'&&kind!=='pin')await experience('preference',{...fields,enabled:false});
 }
 check((await post({action:'experience',op:'preference',kind:'star',target:m.id,enabled:true,conversationId:dest})).status===404,'star rejects wrong conversation');
 const quick={title:'Check in',shortcut:'/check',category:'General',content:'How can we help?',shared:false};
 await experience('save',quick);const [item]=(await experience('list')).items;
 await experience('save',{...item,shared:true});const [shared]=(await experience('list')).items;
 check(shared.mine&&shared.shared&&shared.revision===2&&!sql(db,'select envelope from welmity_admin.wa_quick').includes(quick.content),'encrypted personal and shared quick reply CRUD');
 const reply={action:'send_freeform',recipientId:rec,requestId:randomUUID(),sourceChat:convo,replyTo:m.id,text:'Synthetic reply'};
 check((await post({...reply,recipientId:rid})).status===403,'cross-contact reply blocked');
 const accepted=await call(reply);await call(reply);
 check((await read(convo)).messages.filter(x=>x.replyTo===m.id).length===1,'same-thread reply and idempotent replay');
 const inbound=new URLSearchParams({AccountSid:account,MessageSid:'SM'+'9'.repeat(32),From:'whatsapp:+999999998',To:sender,Body:'Received',NumMedia:'0',OriginalRepliedMessageSid:accepted.providerMessageSid});
 const received=await fetch(origin+new URL(url).pathname,{method:'POST',body:inbound,headers:{'x-twilio-signature':twilioSignature(url,inbound,auth)}});
 const linked=(await read(convo)).messages;
 check(received.ok&&linked.find(x=>x.text==='Received')?.replyTo===linked.find(x=>x.text===reply.text)?.id,'signed inbound reply linked');
 const forward={action:'send_freeform',requestId:randomUUID(),recipientId:rid,sourceChat:convo,forwardId:m.id,text:m.text};
 check((await post({...forward,text:'Changed'})).status===409,'tampered forward denied');
 await call(forward);check((await read(dest)).messages.some(x=>x.forwarded),'forward accepted in destination');
 const upload=randomUUID();
 const staged=await api(`outbound_upload&uploadId=${upload}&conversationId=${convo}`,{method:'POST',body:pdf,headers:{'content-type':'application/pdf','x-wa-filename':'Sample.pdf'}});assert(staged.ok,'PDF upload '+staged.status);
 await call({action:'send_outbound_attachment',requestId:upload,recipientId:rec,conversationId:convo,text:''});
 const file=(await read(convo)).messages.find(x=>x.attachments?.length);assert.equal(file.attachments[0].filename,'Sample.pdf');
 const copy={action:'prepare_forward',requestId:randomUUID(),forwardAttachment:file.attachments[0].id,forwardId:file.id,sourceChat:convo,conversationId:dest,recipientId:rid};
 check((await post(copy)).status===403,'PDF needs separate authorization');
 await call({...copy,authorizeDocument:true});
 check((await post({action:'send_outbound_attachment',requestId:copy.requestId,recipientId:rid,conversationId:dest,text:''})).status===403,'cannot strip forward authorization');
 await call({...copy,action:'send_outbound_attachment',authorizeDocument:true,text:''});
 check(Number((await (await api('budget')).json()).used)===6000,'four distinct reservations including encrypted file forward');
 const sizes=[[1440,1024],[1920,960],[1280,800],[1262,960],[1024,960],[768,960],[390,844],[360,740]];
 const key=async (key,code)=>{
  const event={key,code:key,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code};
  await cdp('Input.dispatchKeyEvent',{...event,type:'keyDown',...(key==='Enter'?{text:'\r',unmodifiedText:'\r'}:{})});
  await cdp('Input.dispatchKeyEvent',{...event,type:'keyUp'});
 };
 const actions='[aria-label="Conversation actions"][aria-expanded]';
 await cdp('Page.navigate',{url:wa+'whatsapp-inbox'});await wait(`!!document.querySelector('.wli-new:enabled')`);
 for(const [w,h] of sizes){
  await viewport(w,h);await shot('list-'+w);
  check(await js(`(()=>{
   const get=s=>document.querySelector(s),list=get('.wli-list'),fab=get('.wli-new'),box=fab.getBoundingClientRect(),bin=get('.wli-sidebar-footer').getBoundingClientRect();
   if(!list.firstElementChild||!get('[aria-label="Search conversations"]')||fab.textContent!=='New Chat'||box.width===0||list.getBoundingClientRect().bottom>box.top||box.bottom>bin.top||bin.bottom>innerHeight||Math.abs(bin.right-box.right)>20)return false;
   const extra=Array.from({length:20},()=>list.firstElementChild.cloneNode(true));list.append(...extra);
   try{list.scrollTop=list.scrollHeight;return list.scrollTop>0&&fab.getBoundingClientRect().top===box.top;}finally{extra.forEach(e=>e.remove());list.scrollTop=0;}
  })()`),'fixed New Chat above bin '+w);
 }
 await viewport(...sizes[0]);await click('.wli-new');await wait(text('Sample Recipient'));await wait(`document.querySelectorAll('.wex-row').length===2`);await shot('01-picker');
 await js(`[...document.querySelectorAll('.wex-row')].find(e=>e.innerText.includes('9998')).click()`);await wait(text('Synthetic reply'));
 await click(actions);await button('Search in chat');await wait(`document.activeElement.getAttribute('aria-label')==='Find in conversation'`);await input('[aria-label="Find in conversation"]','Synthetic');await wait(`!!document.querySelector('mark')`);await click('[aria-label="Next result"]');await click('[aria-label="Previous result"]');await shot('02-search');await click('[aria-label="Close search"]');
 await click('[aria-label="Reply"]');await wait(text('Cancel reply'));await shot('03-reply');await button('Cancel reply');
 await click('[aria-label="Quick replies"]');await wait(text('Insert'));await shot('04-quick');await button('Insert');await wait(`document.querySelector('.wli-composer textarea').value==='How can we help?'`);
 await js(`document.querySelector('.wli-composer textarea').setSelectionRange(3,3)`);await click('[aria-label="Emoji"]');await wait(text('Emoji'));await shot('05-emoji');await click('[aria-label="🙂 smile"]');await wait(`document.querySelector('.wli-composer textarea').value.startsWith('How🙂')`);
 await input('.wli-composer textarea','');await click('[aria-label="Forward"]');await wait(`!!document.querySelector('.wex-row')`);await click('.wex-row');await wait(text('Confirm forward'));await shot('06-forward');await click('dialog.wex header button');
 await click(actions);await click('.wli-settings-toggle');await wait(text('Media & Documents'));await js(`[...document.querySelectorAll('summary')].find(e=>e.innerText==='Media & Documents').click()`);await wait(`document.querySelector('.wli-details').innerText.includes('Sample.pdf')`);await shot('07-gallery');await click('[aria-label="Close customer details"]');
 await js(`(()=>{const d=new DataTransfer();for(const n of [1,2])d.items.add(new File([Uint8Array.from(${JSON.stringify([...png])})],n+'.png',{type:'image/png'}));document.querySelector('.wli-composer').dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:d}));})()`);
 await wait(text('2 dispatches'));await shot('08-batch');await button('Remove attachment');
 for(const [w,h] of sizes){
  await viewport(w,h);await shot('09-chat-'+w);
  check(await js(`(()=>{
   const get=s=>document.querySelector(s),stream=get('.wli-stream'),composer=get('.wli-composer'),box=composer.getBoundingClientRect();
   const top=stream.scrollTop;stream.scrollTop=0;const fixed=box.top===composer.getBoundingClientRect().top;stream.scrollTop=top;
   return fixed&&innerWidth===${w}&&devicePixelRatio===1&&visualViewport.scale===1&&document.querySelectorAll('.wli-chat-header button').length===1&&box.bottom<=innerHeight&&box.width>0&&composer.scrollWidth<=composer.clientWidth+1&&[...composer.querySelectorAll('.wli-compose-footer button,textarea')].every(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.bottom<=box.bottom&&r.top>=box.top});
  })()`),'100% zoom and composer '+w);
  await js(`document.querySelector('${actions}').focus()`);await key('Enter',13);await wait(`!!document.querySelector('.wl-menu>span')`);
  await key('ArrowDown',40);await wait(`document.activeElement.textContent==='Search in chat'`);await shot('menu-'+w);
  check(await js(`(()=>{const r=document.querySelector('.wl-menu>span').getBoundingClientRect(),c=document.querySelector('.wli-chat').getBoundingClientRect();return r.left>=c.left&&r.right<=c.right&&r.top>=c.top&&r.bottom<=c.bottom&&r.height>100;})()`),'menu bounds '+w);
  await key('End',35);await wait(`document.activeElement.textContent==='Delete conversation'`);await key('Escape',27);
  await wait(`document.activeElement.matches('${actions}')&&!document.querySelector('.wl-menu>span')`);
 }
 check(sql(db,'select count(*) from welmity_admin.whatsapp_live_dispatch')==='4','drafts, emoji, drag/drop, previews and cancellation never send');
 await experience('delete',shared);assert.equal((await experience('list')).items.length,0);
}
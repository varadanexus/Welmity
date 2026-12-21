// Invoked only by the disposable template integration harness. No live HTTP.
import assert from 'node:assert/strict';
import {blank,issues,isForm,content,fieldsForBody,variableIds,renderSample} from '../src/lib/admin/whatsapp-template-builder.ts';
export async function testBuilder({GET,POST,NextRequest,origin,token,pool,tx,account,sid,endpoint,request}){
 const form={...blank(),name:'demo',body:'Welcome {{1}}, your visit is confirmed.',fields:[{label:'Guest',sample:'Sample guest'}]};
 const card={...form,kind:'whatsapp/card',header:'Welcome',footer:'Example',body:'Please confirm your upcoming visit.',fields:[],buttons:[{type:'QUICK_REPLY',title:'Confirm',target:''}]};
 assert.ok(issues({...card,body:form.body,fields:form.fields}).length);
 assert.deepEqual(issues(card),[]);assert.equal(content(card,'abc').types['whatsapp/card'].header_text,'Welcome');
 for(const v of [{...card,buttons:[]},{...form,header:'Bad'},{...form,body:'{{1}} {{1}}'},{...form,body:'Welcome {{2}}.'},{...form,fields:[]},{...card,buttons:[...card.buttons,{type:'PHONE',title:'Call',target:'+12025550100'}]}])assert.ok(issues(v).length);
 assert.equal(isForm({...form,language:'xx'}),false);assert.equal(isForm({...form,category:'AUTHENTICATION'}),false);
 const send=async(b,user=token,site=origin)=>POST(new NextRequest(origin+'/api/welmity-whatsapp-templates',{method:'POST',headers:{origin:site,cookie:'welmity_admin_session='+user,'x-welmity-action':'draft','content-type':'application/json'},body:JSON.stringify(b)}));
 const run=async b=>{const r=await send(b),result=await r.json();assert.equal(r.status,200,result.error);return result.draft};
 const save=name=>run({action:'save',form:{...form,name}});
 const op=(d,action='submit')=>({action,id:d.id,revision:d.revision,name:d.form.name,confirm:true});
 const templates=new Map(),approvals=new Map();let creates=0,submits=0,mode='ok';
 globalThis.fetch=async(url,init)=>{
  assert.equal(init.redirect,'error');assert.ok(init.signal);assert.ok(url.startsWith('https://content.twilio.com/v1/Content'));
  if(url===endpoint+'?PageSize=50')return Response.json({contents:[...templates.values()].map(t=>({...t,approval_requests:approvals.get(t.sid)??null})),meta:{next_page_url:null}});
  const id=url.match(/HX[a-f0-9]{32}/)?.[0];
  if(init.method==='GET')return Response.json(url.endsWith('/ApprovalRequests')?{account_sid:account,sid:id,whatsapp:approvals.has(id)?approvals.get(id):{status:'unsubmitted',name:'',category:'',content_type:''}}:templates.get(id));
  assert.equal(init.method,'POST');const body=JSON.parse(init.body);
  if(!id){
   creates++;if(mode==='rate')return new Response(null,{status:429});
   const created={...body,account_sid:account,sid:sid(100+creates)};templates.set(created.sid,created);
   if(mode==='interrupt')await toggle(false);
   if(mode==='timeout')throw new DOMException('timeout','TimeoutError');return Response.json(created,{status:201});
  }
  assert.ok(url.endsWith('/ApprovalRequests/whatsapp'));submits++;
  assert.equal(init.headers['Content-Type'],'application/json');
  assert.deepEqual(body,{name:templates.get(id).friendly_name.slice(0,-34),category:'UTILITY'});
  if(mode==='unclear')return Response.json({...body,status:'unsubmitted'},{status:201});
  if(mode==='late')throw new DOMException('private','TimeoutError');
  if(mode==='malformed')return Response.json({secret:'private'},{status:201});
  if(typeof mode==='number')return Response.json({message:'private',code:mode===409?92009:12345},{status:mode,headers:{'Twilio-Request-Id':'RQ'+'a'.repeat(32)}});
  if(mode==='refused')return new Response(null,{status:400});
  approvals.set(id,{...body,status:'received',type:'whatsapp'});
  if(mode==='lost')throw Error('Lost approval response');return Response.json(approvals.get(id),{status:201});
 };
 process.env.WELMITY_WHATSAPP_TEMPLATE_WRITES_ENABLED='false';
 const original=await save('first');assert.equal((await send(op(original))).status,409);
 const viewControl=async()=> (await GET(request('GET',token,origin,'?view=management'))).json();
 const manager=async()=> (await GET(request('GET',token,origin,'?drafts=1'))).json();
 const update=(revision,enabled,confirm=true,user=token,site=origin)=>POST(new NextRequest(origin+'/api/welmity-whatsapp-templates',{method:'POST',headers:{origin:site,cookie:'welmity_admin_session='+user,'x-welmity-action':'template-control','content-type':'application/json'},body:JSON.stringify({revision,enabled,confirm})}));
 const toggle=async value=>assert.equal((await update((await viewControl()).revision,value)).status,200);
 assert.deepEqual(await viewControl(),{revision:0,application:false,infrastructure:false,history:[]});
 assert.equal((await manager()).enabled,false);
 for(const user of ['','staff']){
  assert.equal((await update(0,true,true,user)).status,403);
  assert.equal((await GET(request('GET',user,origin,'?view=management'))).status,403);
 }
 assert.equal((await update(0,true,true,token,'https://other.invalid')).status,403);
 assert.equal((await update(0,true,false)).status,400);assert.equal((await update(0,'true')).status,400);
 await assert.rejects(tx(c=>c.query('select welmity_admin.whatsapp_save_template_control(0,true,true)')),{code:'42501'});
 await assert.rejects(tx(c=>c.query('update welmity_admin.whatsapp_live_release_control set template_creation_enabled=true')),{code:'42501'});
 assert.deepEqual((await Promise.all([update(0,true),update(0,true)])).map(r=>r.status).sort(),[200,409]);
 const first=(await viewControl()).history[0];assert.equal(first.actor,'QA Owner');assert.ok(Date.parse(first.at));assert.equal(first.previous,false);assert.equal(first.value,true);
 assert.equal((await manager()).enabled,false);assert.equal((await send(op(original))).status,409);
 await toggle(false);
 process.env.WELMITY_WHATSAPP_TEMPLATE_WRITES_ENABLED='true';
 assert.equal((await manager()).enabled,false);assert.equal((await send(op(original))).status,409);
 const {templateControl}=await import('../src/lib/server/whatsapp-template-submission.ts');
 for(const rows of [[],[{application:'true',revision:1}],[{application:true,revision:null}]])assert.equal(await templateControl({query:async()=>({rows})}),null);
 const release='welmity_admin.whatsapp_live_release_control';
 await pool.query(`revoke select on ${release} from welmity_admin_runtime`);
 const unavailable=await manager();assert.equal(unavailable.infrastructure,null);assert.equal(unavailable.enabled,false);assert.equal(unavailable.drafts[0].id,original.id);
 assert.equal((await send(op(original))).status,409);
 await pool.query(`grant select on ${release} to welmity_admin_runtime`);
 await toggle(true);assert.equal((await manager()).enabled,true);
 for(const u of ['staff',''])assert.equal((await send(op(original),u)).status,403);
 assert.equal((await send(op(original),token,'https://invalid.example')).status,403);
 assert.equal((await send({...op(original),confirm:false})).status,409);
 for(const f of [{...form,category:'AUTHENTICATION'},{...form,language:'xx'},{...card,kind:'twilio/media'}])assert.equal((await send({action:'save',form:f})).status,400);
 const edit={...op(original,'save'),form:card};const saved=await run(edit);assert.equal((await send(edit)).status,409);
 assert.equal((await send({...op(saved,'delete'),confirm:false})).status,409);
 assert.equal((await run(op(saved,'delete'))).state,'deleted');assert.equal(creates,0);
 const invalid=await run({action:'save',form:{...form,body:''}});assert.equal((await send(op(invalid))).status,400);
 const cta={...card,buttons:[{type:'PHONE',title:'Call',target:'+12025550100'},{type:'URL',title:'Visit',target:'https://example.org'}]};
 assert.deepEqual(content(cta,'abc').types['whatsapp/card'].actions[0],{type:'PHONE',title:'Call',phone:'+12025550100'});
 const a=await save('parallel');const pair=await Promise.all([send(op(a)),send(op(a))]);assert.deepEqual(pair.map(r=>r.status).sort(),[200,409]);
 assert.equal(creates,1);assert.equal(submits,1);
 const submitted=(await pair.find(r=>r.ok).json()).draft;assert.equal(submitted.state,'submitted');assert.equal((await send(op(submitted,'delete'))).status,409);
 assert.equal((await send(op(await save('parallel')))).status,409);
 mode='rate';assert.equal((await run(op(await save('limited')))).state,'create_failed');
 mode='refused';const failed=await run(op(await save('partial')));assert.equal(failed.state,'approval_failed');assert.ok(failed.sid);
 await toggle(false);assert.equal((await send(op(failed))).status,409);await toggle(true);
 mode='ok';const count=creates;assert.equal((await run(op(await run(op(failed,'reconcile'))))).sid,failed.sid);assert.equal(creates,count);
 const body='Hello {{1}},\n\nYour appointment with {{2}} at {{3}} has been confirmed for {{4}} at {{5}}.\n\nPlease arrive 15 minutes before your scheduled appointment.\n\nThank you,\nTeam WELMITY';
 const variables={'1':'Alex Morgan','2':'Dr. James','3':'Example Hospital','4':'15 January 2027','5':'10:30 AM'};
 const fields=['Patient name','Doctor name','Hospital name','Appointment date','Appointment time'].map((label,i)=>({label,sample:variables[i+1]}));
 const visit={...form,name:'interrupt',body,fields};
 assert.deepEqual(variableIds(body),[1,2,3,4,5]);assert.deepEqual(issues(visit),[]);
 assert.deepEqual(content({...blank(),name:'static',body:'Thank you.'},'abc').variables,{});
 assert.deepEqual(content(form,'abc').variables,{'1':'Sample guest'});
 assert.deepEqual(fieldsForBody(body+' Updated',fields),fields);
 const gap=fieldsForBody(body.replace('{{2}}',''),fields);assert.equal(gap[1].sample,'');assert.equal(gap[2],fields[2]);
 assert.ok(renderSample(visit).includes('Dr. James at Example Hospital'));
 for(const sample of ['', '   ','a\nb','x'.repeat(121),'{{1}}'])assert.throws(()=>content({...form,fields:[{label:'Guest',sample}]},'abc'));
 for(const bad of ['{{0}}','{{01}}','{{2}}','{{9999999999}}','{{1}','{{1}} {{1}}'])assert.ok(issues({...form,body:`Hello ${bad}, welcome to the clinic.`}).length);
 assert.ok(issues({...form,body:'Hello {{1}} your visit is '+ 'x'.repeat(998)}).length);
 const incomplete=await run({action:'save',form:{...visit,fields:fieldsForBody(body,[])}});
 assert.equal((await send(op(incomplete))).status,400);
 const interrupted=await run({...op(incomplete,'save'),form:visit}),approvalCount=submits;
 assert.deepEqual((await manager()).drafts.find(d=>d.id===interrupted.id).form,visit);
 mode='interrupt';
 assert.equal((await send(op(interrupted))).status,409);
 const held=(await manager()).drafts.find(d=>d.id===interrupted.id);
 assert.deepEqual(held.form,visit);
 assert.deepEqual(templates.get(held.sid),{account_sid:account,sid:held.sid,friendly_name:'interrupt_w'+held.id.replaceAll('-',''),language:'en',variables,types:{'twilio/text':{body}}});
 assert.equal(held.state,'created');assert.ok(held.sid);assert.equal(submits,approvalCount);
 assert.equal((await send(op(held))).status,409);assert.equal(submits,approvalCount);
 await toggle(true);mode='ok';const reservedCount=creates;assert.equal((await run(op(await run(op(held,'reconcile'))))).sid,held.sid);assert.equal(creates,reservedCount);
 assert.deepEqual(approvals.get(held.sid),{name:'interrupt',category:'UTILITY',status:'received',type:'whatsapp'});
 console.log('PASS: exact five-sample Content payload, saved revision, SID and approval recovery');
 mode='timeout';const unknown=await run(op(await save('timeout')));assert.equal(unknown.state,'create_unknown');assert.equal((await send(op(unknown))).status,409);
 assert.equal((await send(op(unknown,'reconcile'))).status,409);
 assert.equal((await POST(request('POST'))).status,200);
 await toggle(false);assert.equal((await POST(request('POST'))).status,200);
 const recovered=await run(op(unknown,'reconcile'));assert.equal(recovered.state,'created');assert.ok(recovered.sid);
 assert.equal((await send(op(recovered))).status,409);await toggle(true);
 assert.deepEqual((await pool.query(`select master_enabled,template_enabled,daily_limit from ${release}`)).rows,[{master_enabled:false,template_enabled:false,daily_limit:44}]);
 console.log('PASS: template control matrix, RLS, confirmation, race, audit, read failure, disabled sync/reconciliation and interrupted creation recovery');
 mode='lost';const lost=await run(op(recovered));assert.equal(lost.state,'approval_unknown');const before=submits;
 assert.equal((await send(op(lost))).status,409);assert.equal((await run(op(lost,'reconcile'))).state,'submitted');assert.equal(submits,before);
 approvals.get(lost.sid).status='rejected';approvals.get(lost.sid).rejection_reason='Mock category review';
 assert.equal((await POST(request('POST'))).status,200);
 const view=await (await GET(request('GET',token,origin,'?drafts=1'))).json();assert.equal(view.drafts.find(d=>d.id===lost.id).provider,'rejected');
 assert.ok(!view.drafts.some(d=>d.id===saved.id));
 for(const t of ['whatsapp_template_drafts','whatsapp_template_submission_events']){
  assert.equal((await tx(c=>c.query('select * from welmity_admin.'+t))).rowCount,0);
  await assert.rejects(tx(c=>c.query('delete from welmity_admin.'+t)),{code:'42501'});
 }
 await assert.rejects(tx(c=>c.query('update welmity_admin.whatsapp_template_submission_events set state=state')),{code:'42501'});
 const log=await pool.query('select state from welmity_admin.whatsapp_template_submission_events where draft_id=$1 order by revision',[lost.id]);
 assert.deepEqual(log.rows.map(r=>r.state),['draft','creating','create_unknown','created','approving','approval_unknown','submitted']);
 assert.equal((await pool.query('select * from welmity_admin.whatsapp_operational_templates')).rowCount,5);
 mode='ok';const liveCard=await run({action:'save',form:{...cta,name:'synthetic_card'}});
 const approvedCard=await run(op(liveCard));assert.equal(approvedCard.state,'submitted');
 approvals.get(approvedCard.sid).status='approved';assert.equal((await POST(request('POST'))).status,200);
 const catalogue=await (await GET(request())).json();assert.equal(catalogue.items.find(t=>t.sid===approvedCard.sid).status,'approved');
 const mapping=await pool.query('select * from welmity_admin.whatsapp_operational_templates');assert.deepEqual(mapping.rows.map(v=>v.content_sid).sort(),[1,2,3,4,5].map(sid));
 console.log('PASS: builder validation, draft lifecycle, owner/origin, audit RLS, stale edit, concurrent submit, rate limit, recovery, rejection and sync');
 // Advance only the isolated fixture clock, keeping actual transition and audit guards on all API calls.
 const age=async d=>{
  const c=await pool.connect();try{
   await c.query('begin;set local session_replication_role=replica');
   await c.query(`update welmity_admin.whatsapp_template_drafts set updated_at=now()-interval '91 seconds' where id=$1`,[d.id]);
   await c.query('commit');
  }finally{c.release()}
 };
 const check=d=>run(op(d,'reconcile'));
 mode='unclear';const incident=await run(op(await run({action:'save',form:{...visit,name:'welmity_appointment_confirmation'}})));
 assert.equal(incident.revision,5);assert.equal(incident.state,'approval_unknown');assert.equal(incident.diagnostic.kind,'inconclusive');
 const start=creates,posts=submits,originalContent=templates.get(incident.sid);
 assert.deepEqual(originalContent.variables,variables);assert.equal((await send(op(incident,'reconcile'))).status,409);
 await age(incident);
 for(const bad of [{account_sid:'AC'+'b'.repeat(32)},{types:{}},{variables:{}},{variables:{...variables,3:'changed'}}]){
  templates.set(incident.sid,{...originalContent,...bad});assert.equal((await send(op(incident,'reconcile'))).status,409);
 }
 templates.set(incident.sid,originalContent);
 for(const bad of [null,undefined,{}, {status:'unsubmitted',name:'conflict'}]){
  approvals.set(incident.sid,bad);assert.equal((await send(op(incident,'reconcile'))).status,409);
 }
 approvals.delete(incident.sid);await toggle(false);
 const firstCheck=await check(incident);assert.equal(firstCheck.state,'approval_unknown');assert.equal((await send(op(firstCheck,'reconcile'))).status,409);
 await age(firstCheck);const ready=await check(firstCheck);assert.equal(ready.state,'created');assert.equal(ready.sid,incident.sid);
 assert.equal((await send(op(ready))).status,409);await toggle(true);mode='ok';
 assert.equal((await send(op(ready),'staff')).status,403);assert.equal((await send({...op(ready),confirm:false})).status,409);
 assert.equal(submits,posts);const retries=await Promise.all([send(op(ready)),send(op(ready))]);
 assert.deepEqual(retries.map(r=>r.status).sort(),[200,409]);assert.equal(submits,posts+1);assert.equal(creates,start);
 assert.equal(approvals.get(incident.sid).name,incident.form.name);
 assert.deepEqual((await manager()).drafts.find(d=>d.id===incident.id).history.map(e=>e.state).reverse(),['draft','creating','created','approving','approval_unknown','approval_unknown','created','approving','submitted']);
 for(const status of ['pending','approved','rejected']){
  mode='late';const delayed=await run(op(await save('delay_'+status)));const n=submits;
  await age(delayed);const first=await check(delayed);approvals.set(first.sid,{status,name:first.form.name,category:'UTILITY'});
  const final=await check(first);assert.equal(final.state,'submitted');assert.equal(final.diagnostic.status,status);assert.equal(n,submits);
 }
 for(const [response,kind] of [[400,'validation'],[403,'permission'],[429,'rate_limited'],[409,'duplicate'],['malformed','unexpected'],['late','timeout']]){
  mode=response;const d=await run(op(await save('failure_'+kind)));assert.equal(d.diagnostic.kind,kind);
  const event=(await manager()).drafts.find(v=>v.id===d.id).history[0];assert.ok(!JSON.stringify(event).includes('private'));
  if(typeof response==='number'){assert.equal(event.diagnostic.http,response);assert.equal(event.diagnostic.request,'RQ'+'a'.repeat(32));assert.ok(event.diagnostic.code)}
  if(response===409){await age(d);assert.equal((await send(op(d,'reconcile'))).status,409)}
 }
 console.log('PASS: five-sample incident, visibility fence, mismatches, duplicate lock, sanitized diagnostics, delayed statuses and one concurrent approval-only retry');
}
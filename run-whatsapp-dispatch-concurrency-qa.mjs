import fs from 'node:fs';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const container='supabase_db_welmity-g11-local',base='welmity_whatsapp_qa';
const nonce=randomBytes(6).toString('hex'),db='welmity_waqa_corr_'+nonce;
const root=process.cwd(),children=new Set();
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|pathext|systemroot|windir|comspec|temp|tmp|home|userprofile)$/i.test(k)));
const host=process.platform==='win32'?'npipe:////./pipe/docker_engine':'unix:///var/run/docker.sock';
const local=['--host',host];
const args=d=>[...local,'exec','-i',container,'psql','-X','-qAt','-U','supabase_admin','-d',d,'-v','ON_ERROR_STOP=1'];
function sql(d,q){
 const p=spawnSync('docker',args(d),{input:q,env,encoding:'utf8',timeout:120000,maxBuffer:1024*1024});
 if(p.status!==0)throw Error('Local SQL failed: '+String(p.stderr||p.error).slice(0,1000));
 return p.stdout.trim();
}
function client(){
 const p=spawn('docker',args(db),{env,stdio:'pipe'});children.add(p);
 let stdout='',stderr='',closed=false;
 p.stdout.on('data',x=>stdout+=x.toString());p.stderr.on('data',x=>stderr+=x.toString());p.stdin.on('error',()=>{});
 const done=new Promise(resolve=>{p.on('close',code=>{closed=true;children.delete(p);resolve({code,stdout,stderr})});p.on('error',e=>{closed=true;children.delete(p);resolve({code:-1,stdout,stderr:String(e)})})});
 return {p,done,send:q=>p.stdin.write(q+'\n'),end:q=>p.stdin.end(q+'\n'),ready:async marker=>{for(let i=0;i<100;i++){if(stdout.includes(marker))return;if(closed)throw Error('QA psql stopped: '+stderr);await delay(100);}throw Error('QA psql readiness timeout')}};
}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function waiting(name){
 for(let i=0;i<60;i++){if(sql(db,"select exists(select 1 from pg_stat_activity where application_name='"+name+"' and wait_event_type='Lock');")==='t')return;await delay(100);}
 throw Error('Second QA session did not wait on a lock.');
}
function migration(suffix){const names=fs.readdirSync(root+'/supabase/migrations').filter(n=>/^\d{14}_/.test(n)&&n.endsWith(suffix));if(names.length!==1)throw Error('Expected one migration: '+suffix);return fs.readFileSync(root+'/supabase/migrations/'+names[0],'utf8')}
let created=false;
try{
 const port=spawnSync('docker',[...local,'port',container,'5432/tcp'],{env,encoding:'utf8',timeout:5000});
 assert(port.status===0&&port.stdout?.split(/\r?\n/).some(line=>line.endsWith(':55322')),'Expected local Docker QA container at port 55322');
 assert.equal(sql(base,"select (current_database()='welmity_whatsapp_qa' and not exists(select 1 from welmity_admin.whatsapp_live_release_control where outbound_enabled or inbound_enabled or real_contacts_enabled) and not exists(select 1 from welmity_admin.whatsapp_live_callback_control where inbound_enabled or status_enabled) and not exists(select 1 from welmity_admin.whatsapp_live_inbox_control where enabled or freeform_enabled) and not exists(select 1 from welmity_admin.whatsapp_live_dispatch) and not exists(select 1 from welmity_admin.whatsapp_live_recipients) and to_regclass('welmity_admin.whatsapp_live_dispatch_review_events') is null)::text;"),'true','Clean local QA required');
 const review=migration('_welmity_whatsapp_dispatch_review.sql'),correlation=migration('_welmity_whatsapp_dispatch_correlation.sql');
 sql('postgres','create database '+db+' template '+base+';');created=true;
 sql(db,'begin;\n'+review+'\n'+correlation+'\ncommit;');
 const role=randomUUID(),owner=randomUUID(),recipient=randomUUID(),request=randomUUID(),second=randomUUID(),token='a'.repeat(64),phone='1'.repeat(64),sid='SM'+'b'.repeat(32);
 sql(db,`insert into welmity_admin.roles(id,name,permissions,is_owner) values('${role}','QA Concurrent Owner','{}',true);
 insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password) values('${owner}','qa-concurrent@example.invalid','QA Owner','synthetic-disabled-password','${role}',true,false);
 insert into welmity_admin.whatsapp_live_recipients(id,reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by) values('${recipient}','WA-LIVE-AAAAAAAAAAAA','general','v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),'${phone}','0000',repeat('b',64),'${owner}','${owner}');
 update welmity_admin.whatsapp_live_callback_control set status_enabled=true where singleton;`);
 const insert=(id,proof)=>`insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,created_by,callback_correlation_digest) values('${id}','${recipient}','enquiry_acknowledgement','HX'||repeat('a',32),0,'${owner}','${proof}');`;
 const a=client();a.send('begin;\n'+insert(request,token)+"\nselect 'A_READY';");await a.ready('A_READY');
 const b=client(),bname='qa_corr_b_'+nonce;b.end("set application_name='"+bname+"';set statement_timeout='20s';\n"+insert(second,'c'.repeat(64)));
 await waiting(bname);a.end('commit;');
 const x=await a.done,y=await b.done;assert.equal(x.code,0);assert.notEqual(y.code,0);assert.match(y.stderr,/whatsapp_live_dispatch_one_unresolved/);
 assert.equal(sql(db,'select count(*) from welmity_admin.whatsapp_live_dispatch;'),'1');
 console.log('PASS: simultaneous competing reservations — one committed, second unique guard rejected');
 const c=client();c.send("begin;\nselect welmity_admin.whatsapp_live_correlate_status('"+request+"','"+token+"','"+phone+"','"+sid+"','delivered','"+'d'.repeat(64)+"');\nselect 'C_READY';");await c.ready('C_READY');
 const d=client(),dname='qa_corr_d_'+nonce;
 d.end("set application_name='"+dname+"';set statement_timeout='20s';begin;select pg_advisory_xact_lock(28410,77);update welmity_admin.whatsapp_live_dispatch set outcome='uncertain',updated_at=now() where request_id='"+request+"' and outcome='reserved';commit;");
 await waiting(dname);c.end('commit;');
 assert.equal((await c.done).code,0);assert.equal((await d.done).code,0);
 assert.equal(sql(db,"select outcome||':'||provider_status from welmity_admin.whatsapp_live_dispatch where request_id='"+request+"';"),'accepted:delivered');
 assert.equal(sql(db,'select count(*) from welmity_admin.whatsapp_live_dispatch_callback_events;'),'1');
 console.log('PASS: callback and delayed response serialized; authoritative delivery preserved');
 assert.equal(sql(db,"select (not outbound_enabled and not inbound_enabled and not real_contacts_enabled)::text from welmity_admin.whatsapp_live_release_control where singleton;"),'true');
 if(process.argv.includes('--operations')){
  const prerequisites=['_welmity_whatsapp_unknown_contacts.sql','_welmity_whatsapp_unknown_capture.sql',
   '_welmity_whatsapp_retention_plan.sql','_welmity_whatsapp_content_removal.sql','_welmity_whatsapp_inbound_verification_retry.sql',
   '_welmity_whatsapp_attachments.sql','_welmity_whatsapp_inbox_seen.sql','_welmity_whatsapp_monthly_budget.sql',
   '_welmity_whatsapp_outbound_media.sql','_welmity_whatsapp_operations_control.sql'];
  sql(db,'begin;\n'+prerequisites.map(migration).join('\n')+'\ncommit;');
  sql(db,`update welmity_admin.whatsapp_live_release_control set outbound_enabled=true,real_contacts_enabled=true,daily_limit=2,recipient_daily_limit=2 where singleton;
   update welmity_admin.whatsapp_live_recipients set consent_state='granted',consent_source='written_consent' where id='${recipient}';
   select set_config('welmity.whatsapp_actor','${owner}',false);
   select welmity_admin.whatsapp_live_save_budget(date_trunc('month',now() at time zone 'Asia/Kolkata')::date,0,100,1,1);`);
  const actor=`select set_config('welmity.whatsapp_actor','${owner}',false);`;
  async function compete(label,code,count){
   const winner=randomUUID();
   const first=client();first.send(actor+'\nbegin;\n'+insert(winner,randomBytes(32).toString('hex'))+"\nselect 'LIMIT_READY';");await first.ready('LIMIT_READY');
   const last=client(),lastName='qa_limit_'+nonce+'_'+label;
   last.end("\\set VERBOSITY verbose\nset application_name='"+lastName+"';set statement_timeout='20s';\n"+actor+'\n'+insert(randomUUID(),randomBytes(32).toString('hex')));
   await waiting(lastName);first.end('commit;');
   assert.equal((await first.done).code,0);
   const denied=await last.done;assert.notEqual(denied.code,0);assert.match(denied.stderr,new RegExp(code));
   assert.equal(sql(db,'select count(*) from welmity_admin.whatsapp_live_dispatch;'),String(count));
   sql(db,`update welmity_admin.whatsapp_live_dispatch set outcome='failed' where request_id='${winner}';`);
   console.log('PASS: competing reservation saw the committed '+label+' usage and was denied at the enabled cap');
  }
  sql(db,'update welmity_admin.whatsapp_live_release_control set recipient_limit_enabled=false where singleton;');
  await compete('global','PWO04',2);
  sql(db,'update welmity_admin.whatsapp_live_release_control set daily_limit_enabled=false,recipient_limit_enabled=true,recipient_daily_limit=3 where singleton;');
  await compete('recipient','PWO05',3);
  sql(db,`update welmity_admin.whatsapp_live_release_control set recipient_limit_enabled=false where singleton;
   ${actor}
   select welmity_admin.whatsapp_live_save_budget(date_trunc('month',now() at time zone 'Asia/Kolkata')::date,1,4,1,1);`);
  await compete('monthly','PWB05',4);
 }
 console.log('PASS: no live dispatch or provider requests');
}catch(e){console.error('QA stopped: '+String(e?.message??e));process.exitCode=1;}
finally{
 for(const p of children){p.stdin.destroy();p.kill();}
 if(created){
  try{sql('postgres','drop database '+db+' with (force);');console.log('PASS: isolated concurrency database removed');}
  catch(e){console.error('Cleanup failed for disposable local QA database '+db+'; do not run production commands.');process.exitCode=1;}
 }
}

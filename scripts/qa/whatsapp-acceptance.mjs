import fs from 'node:fs';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import net from 'node:net';
import {generateKeyPairSync,randomBytes,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
const root=fileURLToPath(new URL('../../',import.meta.url)), base='welmity_whatsapp_qa', tag=randomBytes(6).toString('hex');
assert.equal(process.platform,'win32','This runner uses Windows process-tree and Docker named-pipe isolation');
const args=process.argv.slice(2);assert(args.length<=1&&args.every(a=>['--api-only','--limits-only','--baseline','--contacts','--experience','--messaging','--campaigns'].includes(a)),'Unexpected arguments');
const campaigns=args.includes('--campaigns'),messaging=campaigns||args.includes('--messaging');
const contacts=args.includes('--contacts');
const baseline=args.includes('--baseline'), apiOnly=baseline||args.includes('--api-only');
const dep=process.env.WA_QA_NODE_MODULES;assert(dep&&path.isAbsolute(dep)&&fs.existsSync(path.join(dep,'next/dist/bin/next')),'Set WA_QA_NODE_MODULES to an installed node_modules on the same drive as TEMP');
assert.equal(path.parse(dep).root.toLowerCase(),path.parse(tmpdir()).root.toLowerCase(),'Keep dependencies and temp copies on the same Windows drive');
const edgePath=process.env.WA_QA_EDGE;assert(apiOnly||edgePath&&path.isAbsolute(edgePath)&&fs.existsSync(edgePath),'Set WA_QA_EDGE to the local Edge executable');
const db='waqa_ui_'+tag, role='waqa_ui_login_'+tag, pass=randomBytes(28).toString('hex');
const origin='http://localhost:33172', tmp=fs.mkdtempSync(path.join(tmpdir(),'l11a2-ui-'));
 const isolated=root;
const docker=['--host','npipe:////./pipe/docker_engine'];
const container='supabase_db_welmity-g11-local';
const systemEnv=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|pathext|systemroot|windir|comspec|temp|tmp|home|userprofile|localappdata|appdata|systemdrive|programfiles.*|programdata)$/i.test(k)));
const pause=ms=>new Promise(r=>setTimeout(r,ms));
let port,localDb;
const closed=p=>new Promise((resolve,reject)=>{
 const socket=net.connect(p,'127.0.0.1');socket.once('connect',()=>{socket.destroy();reject(Error('Browser listener still active'));});
 socket.once('error',e=>e.code==='ECONNREFUSED'?resolve():reject(e));
});
const portFree=p=>new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(p,'127.0.0.1',()=>s.close(resolve));});
const check=(test,label)=>{assert(test,label);console.log('PASS: '+label);};
function run(args,sql){const r=spawnSync('docker',[...docker,...args],{encoding:'utf8',input:sql,env:systemEnv,timeout:90000});if(r.status!==0)throw Error(`Local Docker/SQL failed (${r.status}): ${r.stderr?.slice(0,750)??r.error?.code}`);return r.stdout.trim();}
const sql=(database,text)=>run(['exec','-i',container,'psql','-X','-qAt','-U','supabase_admin','-d',database,'-v','ON_ERROR_STOP=1'],text+'\n');
const q=x=>"'"+String(x).replaceAll("'","''")+"'";
const migrations=(suffixes)=>suffixes.map(s=>{const d=path.join(root,'supabase','migrations');const matches=fs.readdirSync(d).filter(f=>f.endsWith('_welmity_whatsapp_'+s+'.sql'));assert.equal(matches.length,1,s);return fs.readFileSync(path.join(d,matches[0]),'utf8');}).join('\n');
const screenshots=path.join(tmp,'screenshots');fs.mkdirSync(screenshots);console.log('Artifacts: '+tmp);
 let created=false,roleCreated=false,dev,edge,ws,complete;
try{
 await portFree(33172);
 assert(run(['port',container,'5432/tcp']).split(/\r?\n/).every(x=>x.endsWith(':55322')));
 assert.equal(sql(base,`select (current_database()='${base}' and inet_server_addr() is null and not exists(select 1 from welmity_admin.users) and not exists(select 1 from welmity_admin.whatsapp_live_dispatch) and not exists(select 1 from welmity_admin.whatsapp_live_recipients) and not exists(select 1 from welmity_admin.whatsapp_live_release_control where inbound_enabled or outbound_enabled or real_contacts_enabled) and to_regclass('welmity_admin.whatsapp_live_attachments') is null)::text;`),'true');
 sql('postgres',`create database ${db} template ${base};`);created=true;
 sql(db,'begin;\n'+migrations(['unknown_contacts','unknown_capture','unknown_review','retention_plan','content_removal','retention_execution','role_permissions','staff_read','inbound_verification_retry','attachments','inbox_seen','monthly_budget','dispatch_review','dispatch_correlation','outbound_media','operations_control'])+'\ncommit;');
 sql(db,`revoke connect on database ${db} from public; create role ${role} login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls password ${q(pass)}; grant connect on database ${db} to ${role}; grant welmity_admin_runtime to ${role};`);roleCreated=true;
  const copyList=['src','public','package.json','tsconfig.json','prepare-welmity-pdf-assets.mjs'];
  if(baseline){const archive=path.join(tmp,'baseline.tar');const exported=spawnSync('git',['archive','--format=tar','-o',archive,'b0625c11b9dabbecbadbc5cf8491d129550363b4',...copyList],{cwd:root,env:systemEnv});assert.equal(exported.status,0,'Baseline archive failed');const extracted=spawnSync('tar',['-xf',archive,'-C',tmp],{env:systemEnv});assert.equal(extracted.status,0,'Baseline extraction failed');fs.unlinkSync(archive);}
  else for(const f of copyList)fs.cpSync(path.join(isolated,f),path.join(tmp,f),{recursive:true,filter:p=>!path.basename(p).startsWith('.env')});
  fs.symlinkSync(dep,path.join(tmp,'node_modules'),'junction');
 fs.writeFileSync(path.join(tmp,'next.config.mjs'),'export default {devIndicators:false,experimental:{webpackMemoryOptimizations:true,cpus:2},webpack(config){config.cache=false;return config}};');
 const adapter=path.join(tmp,'src/lib/admin/db.ts');const old=fs.readFileSync(adapter,'utf8');assert(old.includes('Invalid Welmity pooler'));
 fs.writeFileSync(adapter,old.replace(/^export function adminPool\(\)\{.*$/m,`export function adminPool(){if(!pool){if(process.env.NODE_ENV!=='development'||adminOrigin().origin!==${q(origin)})throw Error('QA development only');const u=new URL(process.env.QA_DB??'');if(u.protocol!=='postgresql:'||u.hostname!=='127.0.0.1'||u.port!=='55322'||u.pathname!==${q('/'+db)}||u.username!==${q(role)}||!u.password||u.search||u.hash)throw Error('QA connection refused');pool=new Pool({connectionString:u.href,ssl:false,options:'-c role=welmity_admin_runtime',max:3,idleTimeoutMillis:180000,connectionTimeoutMillis:45000});}return pool;}`));
 for(const name of ['welmity-admin','welmity-whatsapp-live']){const file=path.join(tmp,'src/app/api',name,'route.ts');const src=fs.readFileSync(file,'utf8');fs.writeFileSync(file,src.replace(/console\.error\(('(?:Welmity admin|WhatsApp live admin) request failed')\)/,`console.error($1,(e as {code?:string})?.code??'no-code',e instanceof Error?e.name:'unknown')`));}
 const key=()=>randomBytes(32).toString('base64url');
  if(campaigns){
   const file=path.join(tmp,'src/app/api/welmity-whatsapp-campaigns/route.ts');
   const gate=path.join(tmp,'worker-enabled');
   const life=path.join(tmp,'src/lib/server/whatsapp-campaign-lifecycle.ts');
   fs.writeFileSync(life,fs.readFileSync(life,'utf8').replace("process.env.WELMITY_WHATSAPP_CAMPAIGNS_ENABLED==='true'",`require('node:fs').existsSync(${JSON.stringify(gate)})`));
   const worker=path.join(tmp,'src/lib/server/whatsapp-campaign-worker.ts');
   fs.writeFileSync(worker,fs.readFileSync(worker,'utf8').replace('catch(e){failure=',`catch(e){console.error('QA worker classification',(e as {code?:string}).code??(e as Error).name);failure=`));
   fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('return campaignRequest(c,owner,body);',`if(body.op==='fixtureTick'&&process.env.NODE_ENV==='development'&&adminOrigin().origin==='http://localhost:33172'){
    const {processCampaign}=await import('../../../lib/server/whatsapp-campaign-worker');
    await Promise.all([processCampaign(),processCampaign()]);return {ok:true};
   }return campaignRequest(c,owner,body);`));
   fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('if(e instanceof RequestError)',`console.error('Campaign fixture',e instanceof Error?e.name:'unknown',(e as {code?:string})?.code??'no-code');if(e instanceof RequestError)`));
  }
 const account='AC'+'1'.repeat(32), auth=key(), sender='whatsapp:+12025550101';
 const fakeEnv={WELMITY_WHATSAPP_UNKNOWN_CAPTURE:contacts?'true':'false',WELMITY_WHATSAPP_PUBLIC_ORIGIN:'https://phase-b.invalid',WELMITY_TWILIO_ACCOUNT_SID:account,WELMITY_TWILIO_API_KEY_SID:'SK'+'2'.repeat(32),WELMITY_TWILIO_API_KEY_SECRET:key(),WELMITY_TWILIO_AUTH_TOKEN:auth,WELMITY_WHATSAPP_FROM:sender,WELMITY_WHATSAPP_ENABLED:'true',WELMITY_WHATSAPP_FREEFORM_ENABLED:'true',WELMITY_WHATSAPP_INBOX_CAPTURE:'true',WELMITY_WHATSAPP_ATTACHMENTS_ENABLED:'true',WELMITY_WHATSAPP_OUTBOUND_ATTACHMENTS_ENABLED:'true',WELMITY_GDRIVE_ENABLED:'true',WELMITY_GDRIVE_SERVICE_ACCOUNT_JSON:'synthetic-only',WELMITY_WHATSAPP_RECIPIENT_KEY:key(),WELMITY_WHATSAPP_INBOX_KEY:key()};
 Object.assign(process.env,fakeEnv);
 const {hashPassword}=await import(pathToFileURL(root+'/src/lib/admin/security.ts'));
 const {sealLivePhone,livePhoneDigest,liveRecipientKeyFingerprint}=await import(pathToFileURL(root+'/src/lib/admin/whatsapp-live-recipient-crypto.ts'));
 const {sealInboxText}=await import(pathToFileURL(root+'/src/lib/server/whatsapp-live-inbox-crypto.ts'));
 const {twilioSignature}=await import(pathToFileURL(root+'/src/lib/server/whatsapp-live-callback-security.ts'));
 const owner=randomUUID(), ownerRole=randomUUID(), email='phase-b@example.invalid', pw=key(), hash=await hashPassword(pw), rec=randomUUID(), convo=randomUUID(), phone='+999999998', sid='SM'+'7'.repeat(32), sealed=sealInboxText(sid,'Synthetic acceptance message');
 sql(db,`begin;
 insert into welmity_admin.roles(id,name,permissions,is_owner) values('${ownerRole}','Phase B owner','{}',true);
 insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password) values('${owner}','${email}','Phase B QA Owner',${q(hash)},'${ownerRole}',true,false);
 update welmity_admin.whatsapp_live_release_control set inbound_enabled=true,outbound_enabled=true,real_contacts_enabled=true where singleton;
 update welmity_admin.whatsapp_live_inbox_control set enabled=true,freeform_enabled=true where singleton;
 update welmity_admin.whatsapp_live_callback_control set inbound_enabled=true,status_enabled=true where singleton;
 insert into welmity_admin.whatsapp_live_recipients(id,reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by,consent_state,consent_source) values('${rec}','WA-LIVE-AAAABBBBCCCC','general',${q(sealLivePhone(phone))},'${livePhoneDigest(phone)}','9998','${liveRecipientKeyFingerprint()}','${owner}','${owner}','granted','written_consent');
 insert into welmity_admin.whatsapp_live_conversations(id,recipient_id,last_inbound_at,last_verified_inbound_at,last_verified_inbound_sid) values('${convo}','${rec}',now()-interval '10 minutes',now()-interval '10 minutes','${sid}');
 insert into welmity_admin.whatsapp_live_messages(conversation_id,direction,body_ciphertext,key_fingerprint,occurred_at,provider_message_sid,verified_inbound_at) values('${convo}','inbound','${sealed.ciphertext}','${sealed.fingerprint}',now()-interval '10 minutes','${sid}',now()-interval '10 minutes');
 select set_config('welmity.whatsapp_actor','${owner}',true);
 select welmity_admin.whatsapp_live_save_budget(date_trunc('month',now() at time zone 'Asia/Kolkata')::date,0,1000000,2000,1500);
 commit;`);
 if(baseline){
  const number='+999999991', incoming='SM'+'9'.repeat(32), body=sealInboxText(incoming,'Synthetic pre-migration message');
  assert.equal(sql(db,`update welmity_admin.whatsapp_live_inbox_control set unknown_capture_enabled=true where singleton;
   select welmity_admin.whatsapp_live_ingest_unknown('${incoming}',repeat('d',64),repeat('a',64),'9991',0,'${livePhoneDigest(number)}','${liveRecipientKeyFingerprint()}','${sealLivePhone(number)}','${body.ciphertext}','${body.fingerprint}');
   update welmity_admin.whatsapp_live_inbox_control set unknown_capture_enabled=false where singleton;`),'unknown_stored');
 }
 const snapshotSql=`select jsonb_build_array(
  (select jsonb_agg(to_jsonb(r)-'details_ciphertext'-'directory_key'-'recycled' order by r.id) from welmity_admin.whatsapp_live_recipients r),
  (select jsonb_agg(to_jsonb(u)-'provider_ciphertext' order by u.id) from welmity_admin.whatsapp_live_unknown_contacts u),
  (select jsonb_agg(to_jsonb(c)-'recycled' order by c.id) from welmity_admin.whatsapp_live_conversations c),
  (select jsonb_agg(to_jsonb(m)-'recycled' order by m.id) from welmity_admin.whatsapp_live_messages m),
  (select jsonb_agg(b order by b.id) from welmity_admin.whatsapp_live_callback_receipts b),
  (select to_jsonb(l) from welmity_admin.whatsapp_live_release_control l where singleton))::text;`;
 const preMigration=sql(db,snapshotSql);
 sql(db,'begin;\n'+migrations(['contact_directory'])+'\ncommit;');
 check(preMigration===sql(db,snapshotSql)&&sql(db,`select to_regclass('welmity_admin.wa_recovery') is null and to_regclass('welmity_admin.whatsapp_contact_activity') is not null`)==='t','Contact-directory-only schema preserves the populated fixture');
 const applyLifecycle=()=>{
  sql(db,'begin;\n'+migrations(['lifecycle'])+'\ncommit;');
  check(sql(db,`select not exists(select from welmity_admin.whatsapp_live_messages where recycled is not null union all select from welmity_admin.whatsapp_live_conversations where recycled is not null union all select from welmity_admin.whatsapp_live_recipients where recycled is not null);`)==='t','No rows initially recycled');
  check(preMigration===sql(db,snapshotSql),'L11B migration preserves existing identities, conversations, receipts, content and release settings');
  sql(db,migrations(['experience']));
  check(preMigration===sql(db,snapshotSql),'L11C preserves populated L11B data');
 };
 if(!baseline)applyLifecycle();
 if(messaging||args.includes('--api-only')){
  sql(db,'begin;\n'+migrations(['live_templates','template_drafts','template_control','approval_recovery','template_messaging'])+'\ncommit;');
  if(messaging){
   // Clock offsets exist only in the disposable Next copy. Exercise the real signed ticket and deadline comparisons.
   const route=path.join(tmp,'src/app/api/welmity-whatsapp-live/route.ts'),clock=path.join(tmp,'clock.json');
   fs.writeFileSync(clock,'{}');
   const src=fs.readFileSync(route,'utf8');
   const offset=k=>`Number(JSON.parse(require('node:fs').readFileSync(${JSON.stringify(clock)},'utf8')).${k}||0)`;
   assert(src.includes('Date.now()>Number(expires)')&&src.includes('const verifiedAt=Date.now()'));
   fs.writeFileSync(route,src.replace('Date.now()>Number(expires)',`Date.now()+${offset('review')}>Number(expires)`).replace('const verifiedAt=Date.now()',`const verifiedAt=Date.now()-${offset('provider')}`));
  }
  fakeEnv.WELMITY_TWILIO_WHATSAPP_CONTENT_SID='HX'+'f'.repeat(32);
 }
  // Loopback-only adapter for Docker Desktop installations with a stalled published port.
  if(process.env.WA_QA_LOCAL_PIPE==='1'){
   localDb=net.createServer(socket=>{
    const child=spawn('docker',[...docker,'exec','-i',container,'nc','127.0.0.1','5432'],{env:systemEnv,windowsHide:true});
    socket.on('error',()=>socket.destroy()).on('close',()=>child.kill());
    child.stdin.on('error',()=>socket.destroy());child.on('exit',()=>socket.destroy());
    socket.pipe(child.stdin);child.stdout.pipe(socket);
   });
   await new Promise((resolve,reject)=>localDb.once('error',reject).listen(0,'127.0.0.1',resolve));
   const localPort=localDb.address().port;
   fs.writeFileSync(adapter,fs.readFileSync(adapter,'utf8').replace("u.href,ssl:false",`u.href,ssl:false,port:${localPort}`).replace('connectionString:u.href',`connectionString:u.href.replace(':55322/',':${localPort}/')`));
  }
 const guard=path.join(tmp,'guard.cjs');
 fs.writeFileSync(guard,`const net=require('node:net'), fs=require('node:fs'),{randomBytes}=require('node:crypto');const connect=net.Socket.prototype.connect;net.Socket.prototype.connect=function(...a){const o=Array.isArray(a[0])?a[0][0]:a[0];const h=typeof o==='object'?o?.host:typeof a[1]==='string'?a[1]:undefined;if(h&&!['localhost','127.0.0.1','::1'].includes(h))throw Error('External socket blocked');return connect.apply(this,a);};const real=global.fetch;global.fetch=async function(input,init){const u=new URL(typeof input==='string'||input instanceof URL?input:input.url);if(['localhost','127.0.0.1'].includes(u.hostname))return real(input,init);if(u.hostname==='api.twilio.com'&&u.pathname.endsWith('/Messages.json')&&init?.method==='POST'){const body=new URLSearchParams(init.body),sid='SM'+randomBytes(16).toString('hex');fs.appendFileSync(${JSON.stringify(path.join(tmp,'provider.jsonl'))},JSON.stringify({callback:body.get('StatusCallback'),sid})+'\\n');if(body.get('Body')==='QA ambiguous')throw Error('Synthetic provider connection closed');return Response.json({sid,status:'queued'},{status:201});}throw Error('External fetch blocked');};`);
 // Synthetic one-page document. No remote bytes or project documents.
 let documentBytes='%PDF-1.4\n';const offsets=[];
 for(const body of ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 240 200] /Resources << >> /Contents 4 0 R >>','<< /Length 0 >>\nstream\n\nendstream']){
  offsets.push(documentBytes.length);documentBytes+=`${offsets.length} 0 obj\n${body}\nendobj\n`;
 }
 const pdf=Buffer.from(documentBytes+'xref\n0 5\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Root 1 0 R /Size 5 >>\nstartxref\n${documentBytes.length}\n%%EOF\n`);
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFZkAAAAASUVORK5CYII=','base64');
 const image=path.join(tmp,'synthetic.png');fs.writeFileSync(image,png);
 const source=p=>fs.readFileSync(path.join(tmp,p),'utf8');
 const driveSource=source('src/lib/admin/drive-connectivity.ts'), storageSource=source('src/lib/server/whatsapp-attachment-storage.ts');
 const drive=driveSource.match(/export const DRIVE='([^']+)'/)[1],parent=driveSource.match(/\['WhatsApp','([^']+)'/)[1],attachmentRoot=storageSource.match(/export const ATTACHMENT_ROOT='([^']+)'/)[1];
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
 fakeEnv.WELMITY_GDRIVE_SERVICE_ACCOUNT_JSON=JSON.stringify({type:'service_account',client_email:'synthetic@synthetic.iam.gserviceaccount.com',private_key:privateKey});
 fs.appendFileSync(guard,`\nconst mockDrive=require(${JSON.stringify(path.join(root,'scripts/qa/whatsapp-mock-drive.cjs'))})(${JSON.stringify({drive,parent,root:attachmentRoot})});const guardedFetch=global.fetch;global.fetch=async(input,init)=>{const u=new URL(typeof input==='string'||input instanceof URL?input:input.url);if(['oauth2.googleapis.com','www.googleapis.com'].includes(u.hostname))return mockDrive(u,init);if(u.hostname==='api.twilio.com'&&u.pathname.endsWith('/Media/ME'+'a'.repeat(32)))return new Response(Buffer.from(${JSON.stringify(pdf.toString('base64'))},'base64'),{headers:{'content-type':'application/pdf'}});if(u.hostname==='api.twilio.com'&&/\\/Media\\/ME[0-9a-f]{32}$/.test(u.pathname))return new Response(Buffer.from(${JSON.stringify(png.toString('base64'))},'base64'),{headers:{'content-type':'image/png'}});return guardedFetch(input,init);};`);
 if(messaging)fs.appendFileSync(guard,`\nrequire(${JSON.stringify(path.join(root,'scripts/qa/whatsapp-template-mock.cjs'))})(${JSON.stringify(tmp)});`);
 const log=fs.openSync(path.join(tmp,'next.log'),'w');
 dev=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-H','127.0.0.1','-p','33172','--webpack'],{cwd:tmp,env:{...systemEnv,...fakeEnv,RAYON_NUM_THREADS:"2",UV_THREADPOOL_SIZE:"2",WELMITY_ADMIN_ORIGIN:origin,QA_DB:`postgresql://${role}:${pass}@127.0.0.1:55322/${db}`,NEXT_TELEMETRY_DISABLED:'1',NODE_OPTIONS:`--max-old-space-size=1536 --max-semi-space-size=4 --require="${guard.replaceAll(String.fromCharCode(92),'/')}"`},stdio:['ignore',log,log],windowsHide:true});
 for(let t=0;t<140;t++){if(dev.exitCode!==null)throw Error('Next exited; see next.log');try{const ready=await fetch(origin+'/admin',{signal:AbortSignal.timeout(1500)});if(ready.ok)break;}catch{}if(t===139)throw Error('Next readiness timeout');await pause(350);}
 const login=await fetch(origin+'/api/welmity-admin',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({action:'login',identifier:email,password:pw})});
 check(login.status===200,'real owner credential login via Next API (HTTP '+login.status+')');
 const cookie=login.headers.get('set-cookie')?.match(/welmity_admin_session=([\w-]+)/)?.[1];assert(cookie&&login.headers.get('set-cookie').toLowerCase().includes('httponly'));
 // Blocking Docker SQL calls can outlive the dev server's keep-alive timeout.
 const api=(view,opts={})=>fetch(origin+'/api/welmity-whatsapp-live'+(view?'?view='+view:''),{...opts,headers:{connection:'close',cookie:'welmity_admin_session='+cookie,origin,'content-type':'application/json',...opts.headers}});
 if(baseline){
  const readBaseline=async stage=>{
   const inbox=await api('inbox&conversationId='+convo);const data=await inbox.json();
   check(inbox.ok&&data.conversations.some(t=>t.id===convo)&&data.messages.length===1,stage+' L11A.2 populated inbox');
   const budget=await api('budget');check(budget.ok&&Number((await budget.json()).used)===0,stage+' L11A.2 budget');
   const state=await api('');check(state.ok&&(await state.json()).control.daily_limit===25,stage+' L11A.2 controls');
  };
  await readBaseline('intermediate');
  applyLifecycle();
  await readBaseline('final');
  check(sql(db,'select (master_enabled and template_enabled and inbound_attachments_enabled and outbound_attachments_enabled and daily_limit_enabled and recipient_limit_enabled and budget_enabled and revision=0)::text from welmity_admin.whatsapp_live_release_control where singleton;')==='true','new controls at migration defaults');
  const release=await api('');const c=(await release.json()).control;check(release.ok&&c.outbound_enabled&&c.inbound_enabled&&c.daily_limit===25&&c.recipient_daily_limit===3,'baseline release read');
  const dispatch=async(body)=>{const r=await api('',{method:'POST',body:JSON.stringify(body)});const v=await r.json();check(r.ok&&v.providerStatus==='queued',body.action+' accepted ('+r.status+', '+(v.error??v.providerStatus)+')');};
  await dispatch({action:'send_freeform',requestId:randomUUID(),recipientId:rec,text:'Baseline synthetic text'});
  const uploadId=randomUUID(),upload=await api(`outbound_upload&uploadId=${uploadId}&conversationId=${convo}`,{method:'POST',body:png,headers:{'content-type':'image/png'}});check(upload.ok,'baseline image upload staged (HTTP '+upload.status+')');
  await dispatch({action:'send_outbound_attachment',requestId:uploadId,conversationId:convo,recipientId:rec,text:'Baseline synthetic image'});
  const calls=fs.readFileSync(path.join(tmp,'provider.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
  for(const {callback:url,sid} of calls){const form=new URLSearchParams({AccountSid:account,MessageSid:sid,MessageStatus:'delivered',From:sender,To:'whatsapp:'+phone});const received=await fetch(origin+new URL(url).pathname+new URL(url).search,{method:'POST',body:form,headers:{'x-twilio-signature':twilioSignature(url,form,auth)}});check(received.ok&&sql(db,`select provider_status from welmity_admin.whatsapp_live_dispatch where provider_message_sid=${q(sid)};`)==='delivered','baseline signed callback reconciled');}
  check(sql(db,"select count(*) from welmity_admin.whatsapp_live_dispatch where outcome='accepted';")==='2','baseline reservations persisted');
  const budget=await api('budget');check(budget.ok&&Number((await budget.json()).used)===3000,'baseline budget accounts for both reservations');
  const url='https://phase-b.invalid/api/welmity-whatsapp-webhook',inSid='SM'+'5'.repeat(32),mediaSid='ME'+'4'.repeat(32);
  const form=new URLSearchParams({AccountSid:account,MessageSid:inSid,From:'whatsapp:'+phone,To:sender,Body:'Synthetic incoming image',NumMedia:'1',MediaContentType0:'image/png',MediaUrl0:new URL(`/2010-04-01/Accounts/${account}/Messages/${inSid}/Media/${mediaSid}`,'https://'+['api','twilio','com'].join('.')).href});
  const inbound=await fetch(origin+new URL(url).pathname,{method:'POST',body:form,headers:{'x-twilio-signature':twilioSignature(url,form,auth)}});check(inbound.ok,'baseline inbound attachment webhook acknowledged');
  let attachment;for(let i=0;i<15&&!attachment;i++){attachment=sql(db,`select id from welmity_admin.whatsapp_live_attachments where media_sid=${q(mediaSid)} and state='ready';`);if(!attachment)await pause(500);}
  check(attachment,'baseline inbound attachment ready');
  for(const preview of [false,true]){const r=await api(`attachment&attachmentId=${attachment}&preview=${Number(preview)}`);check(r.ok&&r.headers.get('content-disposition')?.startsWith(preview?'inline':'attachment')&&Buffer.from(await r.arrayBuffer()).equals(png),'baseline authenticated '+(preview?'image preview':'attachment retrieval'));}
  complete='BASELINE_QA_COMPLETE';
 }else{
 const snapshot=await api('operations');check(snapshot.ok,'owner Operations snapshot (HTTP '+snapshot.status+')');
 const initial=await snapshot.json();check(Object.values(initial.features).every(f=>f.effective),'effective controls against synthetic deployment');
 check((await api('role_permissions')).ok,'role permissions with fixture prerequisite installed');
 if(process.argv.includes('--api-only')){
  const requestId=randomUUID();
  const send=await api('',{method:'POST',body:JSON.stringify({action:'send_freeform',requestId,recipientId:rec,text:'Synthetic mocked outbound'})});
  const result=await send.json();check(send.ok&&result.providerStatus==='queued','mocked provider accepts authenticated dispatch (HTTP '+send.status+', '+(result.error??result.providerStatus)+')');
  const {callback:statusUrl,sid:messageSid}=JSON.parse(fs.readFileSync(path.join(tmp,'provider.jsonl'),'utf8').trim());
  const suppressed='SM'+'8'.repeat(32);
  async function callback(url,fields){const form=new URLSearchParams({AccountSid:account,...fields});return fetch(origin+new URL(url).pathname+new URL(url).search,{method:'POST',body:form,headers:{'x-twilio-signature':twilioSignature(url,form,auth)}});}
  sql(db,'update welmity_admin.whatsapp_live_release_control set master_enabled=false where singleton;');
  const receipt=await callback(statusUrl,{MessageSid:messageSid,MessageStatus:'delivered',From:sender,To:'whatsapp:'+phone});
  check(receipt.ok,'signed delivery callback accepted while master paused (HTTP '+receipt.status+')');
  check(sql(db,`select provider_status from welmity_admin.whatsapp_live_dispatch where provider_message_sid='${messageSid}' and request_id='${requestId}';`)==='delivered','exact request and SID reconciled to delivered');
  const inbound=messageSid=>callback('https://phase-b.invalid/api/welmity-whatsapp-webhook',{MessageSid:messageSid,From:'whatsapp:'+phone,To:sender,Body:'Synthetic local inbound',NumMedia:'0'});
  check((await inbound(suppressed)).ok,'paused inbound acknowledged');
  sql(db,'update welmity_admin.whatsapp_live_release_control set master_enabled=true,outbound_enabled=false where singleton;');
  check((await inbound(suppressed)).ok,'suppressed SID replay acknowledged after resume');
  const newSid='SM'+'6'.repeat(32);check((await inbound(newSid)).ok,'inbound acknowledged while outbound paused');
  check(sql(db,`select ((select count(*) from welmity_admin.whatsapp_live_inbound_suppressed where provider_message_sid='${suppressed}')=1 and not exists(select 1 from welmity_admin.whatsapp_live_messages where provider_message_sid='${suppressed}') and exists(select 1 from welmity_admin.whatsapp_live_messages where provider_message_sid='${newSid}'))::text;`)==='true','fresh connection confirms suppression persists without content, and inbound remains enabled');
  const usage=async()=>{const snapshot=await (await api('operations')).json();return [snapshot.metrics.dailyUsed,snapshot.budget.used,sql(db,`select count(*) from welmity_admin.whatsapp_live_dispatch where recipient_id='${rec}';`)];};
  const beforeDeletion=await usage();
  const removed=await api('',{method:'POST',body:JSON.stringify({action:'lifecycle',op:'clear',ids:[convo],reason:'privacy',confirm:'DELETE 1'})});
  check(removed.ok,'clear synthetic dispatched thread');
  check((await callback(statusUrl,{MessageSid:messageSid,MessageStatus:'read',From:sender,To:'whatsapp:'+phone})).ok,'late signed callback acknowledged');
  check(sql(db,`select exists(select from welmity_admin.whatsapp_live_dispatch where request_id='${requestId}' and provider_status='read') and not exists(select from welmity_admin.whatsapp_live_messages where conversation_id='${convo}' and recycled is null);`)==='t','late callback reconciled without resurrection');
  assert.deepEqual(await usage(),beforeDeletion);check(true,'daily, recipient and monthly accounting preserved');
  complete='API_QA_COMPLETE';
 } else {
 edge=spawn(edgePath,['--headless=new','--disable-gpu','--renderer-process-limit=2','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+path.join(tmp,'edge'),'--no-first-run','--disable-background-networking','--disable-component-update','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1','about:blank'],{stdio:'ignore',windowsHide:true});
 let target;
 for(let t=0;t<60&&!target;t++){try{port=Number(fs.readFileSync(path.join(tmp,'edge','DevToolsActivePort'),'utf8').split('\n')[0]);assert(Number.isInteger(port)&&port>0&&port<=65535);target=(await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t=>t.type==='page');}catch{}if(!target)await pause(300);}
 assert(target?.webSocketDebuggerUrl,'Edge CDP unavailable');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
 let id=0;const pending=new Map();
 let confirmations=0,expectedConfirm=false;
 let decision;
 const confirmFixed=async(accept,purpose,name)=>{
  const contact=`${name} · ${phone}`;
  decision={message:`Send a real WhatsApp message to ${contact}? Provider charges may apply. Template: ${purpose.replaceAll('_',' ')}`,accept,seen:false};
  await click('.wtp-fixed');assert(decision.seen,'Expected fixed confirmation');decision=undefined;
 };
 const confirmGrant=async(accept,name,revision)=>{
  const message=`Enable ${name} revision ${revision} for individual Inbox messaging with these fields? This does not send a message.`;
  decision={message,accept,seen:false};await button('Enable for messaging');assert(decision.seen,'Expected native messaging confirmation');decision=undefined;
 };
 ws.addEventListener('message',e=>{
  const m=JSON.parse(e.data),r=pending.get(m.id);
  if(r){pending.delete(m.id);m.error?r.reject(Error(m.error.message)):r.resolve(m.result);}
  if(m.method==='Page.javascriptDialogOpening'){
   const grant=messaging&&decision&&!decision.seen&&m.params.type==='confirm'&&m.params.message===decision.message;
   if(grant)decision.seen=true;
   const accept=grant?decision.accept:expectedConfirm&&m.params.type==='confirm'&&m.params.message.startsWith('Send a real WhatsApp message to +999999998?');
   expectedConfirm=false;if(accept)confirmations++;void cdp('Page.handleJavaScriptDialog',{accept}).catch(e=>console.error(e.message));
  }
 });
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));setTimeout(()=>{if(pending.delete(n))reject(Error('CDP timeout: '+method));},campaigns&&method==='Page.navigate'?180000:60000).unref();});
 const js=async expression=>{const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation: '+expression.slice(0,220));return r.result.value;};
 const wait=async(expr,label=expr)=>{for(let t=0;t<240;t++){try{if(await js(expr))return;}catch{}await pause(300);}throw Error('Browser timeout: '+label+'; state: '+await js('document.body?.innerText?.slice(-1000)').catch(()=>''));};
 const text=t=>`document.body.innerText.includes(${JSON.stringify(t)})`;
 const click=(sel)=>js(`document.querySelector(${JSON.stringify(sel)}).click()`);
 const button=t=>js(`[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(t)}).click()`);
 const wa=origin+'/admin/workspaces/whatsapp?page=';
 await cdp('Page.enable');await cdp('Network.enable');await cdp('Network.setCookie',{url:origin,name:'welmity_admin_session',value:cookie,httpOnly:true,sameSite:'Lax'});
 const viewport=(width,height)=>cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
 await viewport(1440,1024);
 if(messaging){
  const {acceptMessaging}=await import('./whatsapp-template-messaging.mjs');
  const manager=(action,b)=>fetch(origin+'/api/welmity-whatsapp-templates',{method:action?'POST':'GET',headers:{connection:'close',cookie:'welmity_admin_session='+cookie,origin,'content-type':'application/json','x-welmity-action':action||''},body:JSON.stringify(b)});
  if(campaigns){
   const {acceptCampaigns}=await import('./whatsapp-campaigns.mjs');
   const confirmAction=async(message,act)=>{decision={message,accept:true,seen:false};await act();assert(decision.seen,'Missing campaign confirmation');decision=undefined};
   await acceptCampaigns({manager,check,db,sql,owner,rec,cdp,js,wait,click,button,wa,viewport,text,pause,screenshots,tmp,account,origin,cookie,migrations,confirmAction,auth,sender,twilioSignature});
  }else await acceptMessaging({api,manager,check,db,sql,owner,rec,convo,cdp,js,wait,click,button,wa,viewport,text,pause,screenshots,tmp,phone,account,auth,sender,origin,twilioSignature,confirmGrant,confirmFixed,png});
  complete=campaigns?process.env.WA_QA_REVIEW_ONLY==='1'?'REVIEW_QA_COMPLETE':'CAMPAIGN_QA_COMPLETE':'TEMPLATE_MESSAGING_QA_COMPLETE';
 }else if(args.includes('--experience')){
  const {acceptExperience}=await import('./whatsapp-experience.mjs');
  await acceptExperience({api,check,db,sql,owner,rec,convo,cdp,js,wait,click,button,wa,viewport,text,pause,screenshots,png,pdf,phone,account,auth,sender,origin,twilioSignature});
  complete='EXPERIENCE_QA_COMPLETE';
 }else if(contacts){
  const {acceptContacts}=await import('./whatsapp-contacts.mjs');
  await acceptContacts({png,pdf,api,check,db,sql,owner,rec,convo,phone,sender,account,auth,origin,twilioSignature,cdp,js,wait,click,button,wa,viewport,text,pause,screenshots,tmp,sealInboxText});
  complete='CONTACTS_QA_COMPLETE';
 }else{
 await cdp('Page.navigate',{url:wa+'whatsapp-operations'});await wait(text('Recent dispatch issues'));
 const sections=[['overview','Recent dispatch issues'],['messaging','Production messaging'],['limits','Application limits'],['templates','Approved operational templates'],['attachments','Shared Drive storage'],['security','Production safeguards'],['activity','Configuration audit'],['advanced','Legacy preparation and rehearsal']];
 const tab=async name=>await js(`!!document.querySelector('.woc-tabs select').offsetWidth`)?js(`(()=>{const s=document.querySelector('.woc-tabs select');s.value=${JSON.stringify(name)};s.dispatchEvent(new Event('change',{bubbles:true}))})()`):click(`.woc-tabs a[href$="section=${name}"]`);
 for(const [name,heading] of sections){await tab(name);await wait(text(heading));if(name==='activity')await wait(`!${text('Loading audit…')}`);await pause(200);const img=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(screenshots,`${name}.png`),Buffer.from(img.data,'base64'));check(await js(`!!document.querySelector('.woc-tabs a[aria-current="page"][href$="section=${name}"]')`),'desktop tab, URL and screenshot: '+name);}
 await viewport(390,844);
 for(const [name,heading] of sections){await tab(name);await wait(text(heading));check(await js('document.documentElement.scrollWidth <= innerWidth + 2'),'390px layout without page overflow: '+name);}
 await viewport(1440,1024);await tab('limits');await wait(text('Application limits'));
 await click('.woc-switch input');await button('Cancel changes');await wait(text('No unsaved changes'));check(await js('document.querySelector(".woc-switch input").checked'),'cancel restores saved toggle');
 await click('.woc-switch input');await button('Review and save');await wait('document.querySelector("dialog").open');await button('Back');await wait('!document.querySelector("dialog").open');check(await js(text('Unsaved changes')),'confirmation Back does not save');
 await button('Review and save');await button('Confirm changes');await wait(text('Live settings saved.'));await wait(`document.querySelector('.woc-switch input')?.checked===false`);check(true,'global limit toggle persisted');
 let state=(await (await api('operations')).json()).control;check(state.daily_limit===25&&state.recipient_daily_limit===3&&!state.daily_limit_enabled,'saved numeric limits preserved while disabled');
 await click('.woc-switch input');await button('Review and save');await button('Confirm changes');await wait(`document.querySelector('.woc-switch input')?.checked===true && ${text('No unsaved changes')}`);
 await tab('activity');await wait(text('daily limit enabled'));check(true,'toggle changes visible in authenticated audit');
 await tab('limits');await wait(text('Application limits'));
 const readControl=async()=>(await (await api('operations')).json());
 const budgetRow=()=>sql(db,"select jsonb_build_array(cap_units,template_units,freeform_units,revision) from welmity_admin.whatsapp_live_monthly_budgets;");
 const originalBudget=budgetRow(), changes=[];
 const toggleLimit=async(label,key,value)=>{const previous=(await readControl()).control;assert.equal(previous[key],!value);await js(`[...document.querySelectorAll('.woc-switch')].find(e=>e.textContent.trim()===${JSON.stringify(label)}).querySelector('input').click()`);await button('Review and save');await button('Confirm changes');await wait(text('No unsaved changes'));const now=(await readControl()).control;assert.equal(now.revision,previous.revision+1);assert.equal(now[key],value);assert.equal(now.daily_limit,25);assert.equal(now.recipient_daily_limit,3);changes.push({key,revision:now.revision,value});check(true,label+' persisted as '+value);};
 const sendTracked=async(label)=>{const before=await readControl();const requestId=randomUUID();const res=await api('',{method:'POST',body:JSON.stringify({action:'send_freeform',requestId,recipientId:rec,text:'QA '+label})});const body=await res.json();assert.equal(res.status,200,body.error);assert.equal(body.providerStatus,'queued');const after=await readControl();assert.equal(after.metrics.dailyUsed,before.metrics.dailyUsed+1);assert.equal(Number(after.budget.used),Number(before.budget.used)+1500);check(true,label+': counted and priced reservation');};
 if(process.argv.includes('--limits-only')){
  await toggleLimit('Enforce recipient daily limit','recipient_limit_enabled',false);await sendTracked('recipient cap disabled');await toggleLimit('Enforce recipient daily limit','recipient_limit_enabled',true);
  await toggleLimit('Enforce monthly budget','budget_enabled',false);await sendTracked('monthly budget disabled');await toggleLimit('Enforce monthly budget','budget_enabled',true);
  check(budgetRow()===originalBudget,'original monthly cap, rates and revision unchanged');
  await tab('activity');await wait(text('recipient limit enabled'));await wait(text('budget enabled'));
  const afterRestore=(await readControl()).control;
  const audits=()=>sql(db,"select coalesce(jsonb_agg(to_jsonb(e) order by e.revision,e.setting),'[]') from welmity_admin.whatsapp_live_configuration_events e;");
  const persisted=JSON.parse(audits());for(const x of changes){const a=persisted.find(a=>a.setting===x.key&&a.revision===x.revision);assert(a);assert.equal(a.actor_id,owner);assert.equal(a.previous_value,!x.value);assert.equal(a.new_value,x.value);assert(Number.isFinite(Date.parse(a.recorded_at)));}check(true,'fresh psql session verified all four audit rows and field values');
  const {revision,real_contacts_enabled,...settings}=afterRestore;
  const payload={action:'save_controls',confirm:true,revision,settings:{...settings,budget_enabled:false}};
  const post={method:'POST',body:JSON.stringify(payload)};
  const denied=await fetch(origin+'/api/welmity-whatsapp-live',{...post,headers:{origin,'content-type':'application/json'}});assert([401,403].includes(denied.status),`Expected auth rejection, got ${denied.status}`);
  const stale=await api('',{...post,body:JSON.stringify({...payload,revision:revision-1})});assert.equal(stale.status,409);
  assert.deepEqual((await readControl()).control,afterRestore);assert.deepEqual(JSON.parse(audits()),persisted);check(true,'unauthenticated and stale writes changed neither settings nor audit');
  complete='LIMITS_QA_COMPLETE';
 }else{
 await tab('limits');await wait(text('Application limits'));await js(`document.querySelectorAll('.woc-switch input')[1].click()`);await button('Review and save');
 sql(db,'update welmity_admin.whatsapp_live_release_control set revision=revision+1 where singleton;');
 await button('Confirm changes');await wait(`document.querySelector('.woc .wa-error')?.textContent.toLowerCase().includes('changed')`,'revision conflict shown');check(true,'stale revision rejected in browser');
 await button('Cancel changes');await button('Refresh');await wait(text('Application limits'));
 sql(db,`update welmity_admin.sessions set created_at=now()-interval '11 minutes' where user_id='${owner}';`);
 await js(`document.querySelectorAll('.woc-switch input')[2].click()`);await button('Review and save');await button('Confirm changes');await wait(text('Sign in again using your normal authentication and MFA policy'));check(true,'stale authentication rejected in browser');
 sql(db,`update welmity_admin.sessions set created_at=now() where user_id='${owner}';`);
 await button('Cancel changes');await tab('messaging');await wait(text('Production messaging'));
 async function webhook(messageSid,text,statusUrl,delivery){const url=statusUrl??'https://phase-b.invalid/api/welmity-whatsapp-webhook';const form=new URLSearchParams(delivery?{AccountSid:account,MessageSid:messageSid,MessageStatus:delivery,From:sender,To:'whatsapp:'+phone}:{AccountSid:account,MessageSid:messageSid,From:'whatsapp:'+phone,To:sender,Body:text,NumMedia:'0'});return fetch(origin+new URL(url).pathname+new URL(url).search,{method:'POST',body:form,headers:{'x-twilio-signature':twilioSignature(url,form,auth)}});}
 const suppressed='SM'+'8'.repeat(32);await click('.woc-switch input');await button('Review and save');await button('Confirm changes');await wait(`document.querySelector('.woc-switch input')?.checked===false&&${text('No unsaved changes')}`);
 for(let i=0;i<2;i++)check((await webhook(suppressed,'Phase B suppressed body')).ok,'signed paused webhook acknowledgment '+(i+1));
 check(sql(db,`select ((select count(*) from welmity_admin.whatsapp_live_inbound_suppressed where provider_message_sid='${suppressed}')=1 and not exists(select 1 from welmity_admin.whatsapp_live_messages where provider_message_sid='${suppressed}') and not exists(select 1 from welmity_admin.whatsapp_live_callback_receipts where provider_message_sid='${suppressed}'))::text;`)==='true','deduplicated content-free suppression');
 await cdp('Page.navigate',{url:wa+'whatsapp-inbox'});await wait(text('WhatsApp Inbox'));await wait(text('9998'));
 await js(`[...document.querySelectorAll('button')].find(e=>e.textContent.includes('9998')).click()`);await wait(text('Live messaging disabled.'));check(true,'exact master pause inbox restriction');
 sql(db,'update welmity_admin.whatsapp_live_release_control set master_enabled=true where singleton;');
 await wait(text('Synthetic acceptance message'));await wait(`!!document.querySelector('input[type=file]:not([disabled])')`,'attachment composer enabled after automated refresh');check(true,'inbox polls and resumes attachment composer');
 const notice='Message accepted by provider. Delivery confirmation pending.';
 await js(`(()=>{const el=document.querySelector('textarea[aria-label="WhatsApp message"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'Synthetic mocked outbound');el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
 await wait(`!document.querySelector('.wli-send').disabled`,'enabled send button');
 expectedConfirm=true;await click('.wli-send');await wait(text(notice),'mocked provider accepts free-form dispatch from browser');check(confirmations===1,'mocked provider accepts free-form dispatch after native confirmation');
 const {callback,sid:providerSid}=JSON.parse(fs.readFileSync(path.join(tmp,'provider.jsonl'),'utf8').trim().split('\n').at(-1));
 sql(db,'update welmity_admin.whatsapp_live_release_control set master_enabled=false where singleton;');
 check((await webhook(providerSid,'',callback,'delivered')).ok,'signed delivery callback works while master paused');
 check(sql(db,`select provider_status from welmity_admin.whatsapp_live_dispatch where provider_message_sid=${q(providerSid)};`)==='delivered','previously initiated send reconciles to exact delivered status');
 await wait(`!${text(notice)}&&document.body.innerText.toLowerCase().includes('delivered')`,'delivery confirmation reconciled on poll');check(true,'browser confirmation clears when exact dispatch is delivered');
 sql(db,'update welmity_admin.whatsapp_live_release_control set master_enabled=true where singleton;');
 await wait(`!!document.querySelector('input[type=file]:not([disabled])')`,'attachment input available again');
 const {root:{nodeId}}=await cdp('DOM.getDocument');const fileInput=await cdp('DOM.querySelector',{nodeId,selector:'input[type=file]'});assert(fileInput.nodeId);
 await cdp('DOM.setFileInputFiles',{nodeId:fileInput.nodeId,files:[image]});await wait(text('Send attachment'));
 expectedConfirm=true;await click('.wli-send');await wait(text(notice),'attachment queued notification');check(confirmations===2,'image submitted through browser and queued');
 const records=()=>fs.readFileSync(path.join(tmp,'provider.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
 const attach=records().at(-1);assert.notEqual(attach.sid,providerSid);
 check((await webhook(providerSid,'',callback,'read')).ok,'unrelated signed callback accepted');
 check(sql(db,`select provider_status from welmity_admin.whatsapp_live_dispatch where provider_message_sid=${q(providerSid)};`)==='read','exact signed read receipt persisted');
 await wait(`document.body.innerText.toLowerCase().includes('read')`,'unrelated callback observed in inbox');check(await js(text(notice)),'unrelated callback does not clear current notice');
 check((await webhook(attach.sid,'',attach.callback,'delivered')).ok,'signed image delivery callback accepted');
 await wait(`!${text(notice)}&&[...document.querySelectorAll('.wli-bubble.wli-outbound')].at(-1)?.innerText.toLowerCase().includes('delivered')`,'attachment Delivered and exact notice cleared');check(true,'attachment receipt reconciled automatically');
 await js(`(()=>{const el=document.querySelector('textarea[aria-label="WhatsApp message"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'QA ambiguous');el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
 await wait(`!document.querySelector('.wli-send').disabled`);expectedConfirm=true;await click('.wli-send');await wait(text('Delivery outcome uncertain.'));
 const count=records().length;await pause(11000);check(confirmations===3&&count===3&&records().length===count&&await js(`document.querySelector('.wli-send').disabled&&${text('Delivery outcome uncertain.')}`),'ambiguous dispatch remains blocked without automatic resubmission');
 sql(db,'update welmity_admin.whatsapp_live_release_control set master_enabled=true,outbound_enabled=false where singleton;');
 check((await webhook(suppressed,'Replay must not be stored')).ok,'paused SID remains suppressed after resume');
 const newSid='SM'+'6'.repeat(32);check((await webhook(newSid,'Inbound while outbound paused')).ok,'signed inbound accepted during outbound pause');
 check(sql(db,`select ((select count(*) from welmity_admin.whatsapp_live_inbound_suppressed where provider_message_sid='${suppressed}')=1 and not exists(select 1 from welmity_admin.whatsapp_live_messages where provider_message_sid='${suppressed}') and exists(select 1 from welmity_admin.whatsapp_live_messages where provider_message_sid='${newSid}') and (select count(*) from welmity_admin.whatsapp_live_configuration_events)>2)::text;`)==='true','fresh session sees durable audit and suppression, no replayed content');
 complete='BROWSER_QA_COMPLETE';
 }
 }
 }
 }
}catch(e){console.error(e);process.exitCode=1;}
finally{
 localDb?.close();
 ws?.close(); for(const p of [edge,dev])if(p?.pid)spawnSync('taskkill',['/PID',String(p.pid),'/T','/F'],{windowsHide:true});
 try{if(created)sql('postgres',`drop database ${db} with (force);`);if(roleCreated)sql('postgres',`drop role ${role};`);if(created){assert.equal(sql('postgres',`select (not exists(select 1 from pg_database where datname=${q(db)}) and not exists(select 1 from pg_roles where rolname=${q(role)}))::text;`),'true');console.log('Disposable browser database and login removed');}if(dev||edge){for(let i=0;;i++){try{await portFree(33172);if(port)await closed(port);break;}catch(e){if(i>=30)throw e;await pause(250);}}}if(complete&&!process.exitCode)console.log(complete);}catch(e){console.error('Cleanup failed for '+db+' / '+role+': '+e.message);process.exitCode=1;}
}
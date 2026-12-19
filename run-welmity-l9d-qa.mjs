import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {spawnSync,spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import net from 'node:net';
const root=process.cwd(),container='supabase_db_welmity-g11-local',base='welmity_whatsapp_qa',port=55322,origin='http://127.0.0.1:3101';
const pointer=path.join(os.tmpdir(),'WELMITY-L9D-qa-state.json');
const mode=process.argv[2];
const mockFile=path.join(root,'welmity-l9d-fetch-guard.cjs');
const liveRoute=path.join(root,'src','app','api','welmity-whatsapp-live','route.ts');
const sha=s=>createHash('sha256').update(s).digest('hex'),token=()=>randomBytes(32).toString('base64url');
const literal=v=>"'"+String(v).replaceAll("'","''")+"'";
const ident=v=>{if(!/^[a-z0-9_]+$/.test(v))throw Error('Invalid identifier');return '"'+v+'"'};
function docker(args,input,secret=[]){
 const r=spawnSync('docker',args,{input,encoding:'utf8',maxBuffer:8*1024*1024,timeout:120000});
 if(r.status!==0){let m=String(r.stderr||r.error||'Docker failed');for(const k of secret)m=m.replaceAll(k,'[redacted]');throw Error(m.slice(0,2000));}
 return r.stdout.trim().replace(/\r\n/g,'\n');
}
function psql(db,sql,secret=[]){return docker(['exec','-i',container,'psql','-X','-qAt','-U','supabase_admin','-d',db,'-v','ON_ERROR_STOP=1'],sql,secret)}
function load(){
 const s=JSON.parse(fs.readFileSync(pointer,'utf8'));
 if(!/^welmity_waqa_[0-9a-f]{12}$/.test(s.db)||s.login!==s.db+'_login'||s.dir!==path.join(path.dirname(root),s.db)||s.root!==root)throw Error('Invalid QA state or working directory');
 return s;
}
const qaDbCode=`import {Pool,type PoolClient} from 'pg';
let pool:Pool|undefined;
export function adminOrigin(){if(process.env.NODE_ENV!=='development'||process.env.WELMITY_LOCAL_QA!=='true')throw Error('QA guard');return new URL('http://127.0.0.1:3101')}
export function adminPool(){adminOrigin();const database=process.env.QA_DB_NAME??'',user=process.env.QA_DB_USER??'',password=process.env.QA_DB_PASSWORD??'';if(!/^welmity_waqa_[0-9a-f]{12}$/.test(database)||user!==database+'_login'||!password)throw Error('QA DB guard');if(!pool)pool=new Pool({host:'127.0.0.1',port:55322,database,user,password,ssl:false,max:2,connectionTimeoutMillis:5000});return pool}
export async function transaction<T>(fn:(c:PoolClient)=>Promise<T>):Promise<T>{const c=await adminPool().connect();try{await c.query('begin');await c.query('set local role welmity_admin_runtime');await c.query("set local statement_timeout = '8000ms'");const r=await fn(c);await c.query('commit');return r}catch(e){await c.query('rollback').catch(()=>{});const issue=e as {code?:unknown;constraint?:unknown};if(typeof issue?.code==='string'&&/^[A-Z0-9]{5}$/.test(issue.code))console.error('QA SQLSTATE '+issue.code+(typeof issue.constraint==='string'&&/^[a-z0-9_]+$/.test(issue.constraint)?' constraint '+issue.constraint:''));throw e}finally{c.release()}}
`;
const qaLoginCode=`import {NextRequest,NextResponse} from 'next/server';
export const dynamic='force-dynamic';
export async function GET(r:NextRequest){
 if(process.env.NODE_ENV!=='development'||process.env.WELMITY_LOCAL_QA!=='true'||r.headers.get('host')!=='127.0.0.1:3101'||!(r.headers.get('sec-fetch-site')===null||['same-origin','none'].includes(r.headers.get('sec-fetch-site')??'')))return new NextResponse(null,{status:404});
 const actor=r.nextUrl.searchParams.get('as');const t=actor==='owner'?process.env.QA_OWNER_TOKEN:actor==='staff'?process.env.QA_STAFF_TOKEN:actor==='other'?process.env.QA_OTHER_TOKEN:undefined;
 if(!t||!/^[-_a-zA-Z0-9]{43}$/.test(t))return new NextResponse(null,{status:400});
 const response=NextResponse.redirect(new URL('/admin','http://127.0.0.1:3101'),303);
 response.cookies.set('welmity_admin_session',t,{httpOnly:true,sameSite:'strict',path:'/',secure:false,maxAge:7200});response.headers.set('Cache-Control','no-store, private');return response;
}
`;
function qaWrite(s,relative,value){const f=path.join(s.dir,relative);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,value,'utf8')}
async function prepare(){
 if(!fs.existsSync(mockFile))throw Error('Missing L9D mock preload');
 if(!fs.readFileSync(liveRoute,'utf8').includes('last_verified_inbound_at::text as last_verified_inbound_at,welmity_admin.whatsapp_service_window_open'))throw Error('Install L9D.1 precision fix first.');
 if(fs.existsSync(pointer))throw Error('Existing QA state; stop server and run --cleanup first.');
 if(!fs.existsSync(path.join(root,'scripts','test-whatsapp-consolidated-qa.sql'))||!fs.existsSync(path.join(root,'node_modules','next','dist','bin','next')))throw Error('Run from installed WELMITY project after L9A.');
 const mapping=docker(['port',container,'5432/tcp']);if(!mapping.includes(':55322'))throw Error('Expected local QA mapping 55322.');
 const clean=psql(base,`select (not exists(select 1 from welmity_admin.whatsapp_live_release_control where outbound_enabled or inbound_enabled or real_contacts_enabled) and not exists(select 1 from welmity_admin.whatsapp_live_inbox_control where enabled or freeform_enabled) and not exists(select 1 from welmity_admin.whatsapp_live_callback_control where inbound_enabled or status_enabled) and not exists(select 1 from welmity_admin.whatsapp_live_recipients) and not exists(select 1 from welmity_admin.whatsapp_live_conversations) and not exists(select 1 from welmity_admin.whatsapp_live_dispatch) and not exists(select 1 from welmity_admin.whatsapp_live_messages) and to_regclass('welmity_admin.whatsapp_live_unknown_contacts') is null and to_regclass('welmity_admin.whatsapp_live_role_permissions') is null)::text;`);
 if(clean!=='true')throw Error('Base QA DB is not clean with release flags OFF. No changes made.');
 const db='welmity_waqa_'+randomBytes(6).toString('hex'),login=db+'_login',dir=path.join(path.dirname(root),db);
 if(fs.existsSync(dir))throw Error('QA clone directory exists.');
 if(psql('postgres',`select (exists(select 1 from pg_database where datname=${literal(db)}) or exists(select 1 from pg_roles where rolname=${literal(login)}))::text;`)!=='false')throw Error('QA database or role name already exists.');
 const s={root,db,login,dir,password:token(),inboxKey:token(),recipientKey:token(),ownerToken:token(),staffToken:token(),otherToken:token(),owner:randomUUID(),staff:randomUUID(),other:randomUUID(),staffRole:randomUUID(),ownerRole:randomUUID(),contacts:[randomUUID(),randomUUID()],threads:[randomUUID(),randomUUID()],raceRequest:randomUUID(),freeformRequest:randomUUID(),timeoutRequest:randomUUID(),mockToken:token(),mockSecret:token()};
 const secrets=[s.password,s.ownerToken,s.staffToken,s.otherToken,s.inboxKey,s.recipientKey,s.mockToken,s.mockSecret];
 fs.writeFileSync(pointer,JSON.stringify(s),{flag:'wx',mode:0o600});
 try{
  psql('postgres',`create database ${ident(db)} template ${ident(base)};\ncreate role ${ident(login)} login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls password ${literal(s.password)};\ngrant welmity_admin_runtime to ${ident(login)};\ngrant connect on database ${ident(db)} to ${ident(login)};`,secrets);
  const q=fs.readFileSync(path.join(root,'scripts','test-whatsapp-consolidated-qa.sql'),'utf8'),names=[...q.matchAll(/^\\ir \.\.\/supabase\/migrations\/([0-9]+_welmity_whatsapp_[a-z_]+\.sql)\s*$/gm)].map(m=>m[1]);
  if(names.length!==12||new Set(names).size!==12||!names.at(-1).endsWith('_welmity_whatsapp_consolidated_ciphertext.sql'))throw Error('L9A migration chain mismatch');
  for(const suffix of ['_welmity_whatsapp_dispatch_review.sql','_welmity_whatsapp_dispatch_correlation.sql']){
   const found=fs.readdirSync(path.join(root,'supabase','migrations')).filter(n=>/^\d{14}_/.test(n)&&n.endsWith(suffix));
   if(found.length!==1||found[0]<=names.at(-1))throw Error('L9C migration chain mismatch');
   names.push(found[0]);
  }
  psql(db,'begin;\n'+names.map(n=>fs.readFileSync(path.join(root,'supabase','migrations',n),'utf8')).join('\n')+'\ncommit;');
  process.env.WELMITY_WHATSAPP_INBOX_KEY=s.inboxKey;process.env.WELMITY_WHATSAPP_RECIPIENT_KEY=s.recipientKey;
  const crypto=await import(pathToFileURL(path.join(root,'src/lib/admin/whatsapp-live-recipient-crypto.ts')).href);
  const inbox=await import(pathToFileURL(path.join(root,'src/lib/server/whatsapp-live-inbox-crypto.ts')).href);
  let sql=`begin;
insert into welmity_admin.roles(id,name,permissions,is_owner) values('${s.ownerRole}','QA Browser Owner','{}',true),('${s.staffRole}','QA Browser Staff','{}',false);
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password) values
('${s.owner}','qa-browser-owner@example.invalid','QA Owner','synthetic-disabled-password','${s.ownerRole}',true,false),
('${s.staff}','qa-browser-staff@example.invalid','QA Staff','synthetic-disabled-password','${s.staffRole}',true,false),
('${s.other}','qa-browser-other@example.invalid','QA Other','synthetic-disabled-password','${s.staffRole}',true,false);
insert into welmity_admin.sessions(token_hash,user_id,expires_at) values('${sha(s.ownerToken)}','${s.owner}',now()+interval '2 hours'),('${sha(s.staffToken)}','${s.staff}',now()+interval '2 hours'),('${sha(s.otherToken)}','${s.other}',now()+interval '2 hours');
select set_config('welmity.whatsapp_actor','${s.owner}',true);
select welmity_admin.whatsapp_live_save_role_permissions('${s.staffRole}',0,true,true,false,false,false);
select welmity_admin.whatsapp_live_release_staff_read('${s.staffRole}',1,0,true);
update welmity_admin.whatsapp_live_inbox_control set enabled=true,staff_read_enabled=true where singleton;
update welmity_admin.whatsapp_live_release_control set real_contacts_enabled=true where singleton;
update welmity_admin.whatsapp_operational_templates set content_sid='HX${'f'.repeat(32)}',provider_verified=true,provider_verified_at=now(),revision=revision+1,updated_by='${s.owner}',updated_at=now() where purpose='enquiry_acknowledgement';
`;
  for(let i=0;i<2;i++){
   const phone=i===0?'+99999998':'+999999999999999',cipher=crypto.sealLivePhone(phone),sid='SM'+String(i+1).repeat(32),message=inbox.sealInboxText(sid,i===0?'Synthetic QA message Alpha':'Synthetic QA message Beta');
   sql+=`insert into welmity_admin.whatsapp_live_recipients(id,reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by,consent_state,consent_source) values('${s.contacts[i]}','WA-LIVE-${(i===0?'A':'B').repeat(12)}','general',${literal(cipher)},'${crypto.livePhoneDigest(phone)}','${phone.slice(-4)}','${crypto.liveRecipientKeyFingerprint()}','${s.owner}','${s.owner}','granted','written_consent');
insert into welmity_admin.whatsapp_live_conversations(id,recipient_id,assigned_to) values('${s.threads[i]}','${s.contacts[i]}','${i===0?s.staff:s.other}');
insert into welmity_admin.whatsapp_live_messages(conversation_id,provider_message_sid,direction,body_ciphertext,key_fingerprint,occurred_at) values('${s.threads[i]}','${sid}','inbound',${literal(message.ciphertext)},'${message.fingerprint}',now());
`;
  }
  sql+='commit;';psql(db,sql,secrets);
  fs.mkdirSync(dir,{recursive:false});
  fs.cpSync(path.join(root,'src'),path.join(dir,'src'),{recursive:true,filter:f=>!path.basename(f).startsWith('.env')&&!fs.lstatSync(f).isSymbolicLink()});
  for(const n of fs.readdirSync(root))if(/^(?:package\.json|tsconfig\.json|jsconfig\.json|next-env\.d\.ts|(?:next|postcss|tailwind|eslint)\.config\.(?:js|mjs|cjs|ts|mts))$/.test(n)&&fs.statSync(path.join(root,n)).isFile())fs.copyFileSync(path.join(root,n),path.join(dir,n));
  fs.symlinkSync(path.join(root,'node_modules'),path.join(dir,'node_modules'),'junction');
  if(fs.existsSync(path.join(root,'public')))fs.symlinkSync(path.join(root,'public'),path.join(dir,'public'),'junction');
  qaWrite(s,'src/lib/admin/db.ts',qaDbCode);
  qaWrite(s,'src/app/api/welmity-qa-session/route.ts',qaLoginCode);
  qaWrite(s,'qa-fetch-guard.cjs',fs.readFileSync(mockFile,'utf8'));
  qaWrite(s,'.welmity-qa-marker',db);
  console.log('PASS: isolated clone prepared with synthetic identities and mock fetch. No production source changed. Next: --start');
 }catch(e){console.error('Preparation failed; run --cleanup to remove disposable QA resources.');throw e;}
}
function start(){
 const s=load();if(fs.readFileSync(path.join(s.dir,'.welmity-qa-marker'),'utf8')!==s.db)throw Error('Missing QA marker');
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|SYSTEMROOT|WINDIR|TEMP|TMP|USERPROFILE|APPDATA|LOCALAPPDATA|COMSPEC|PATHEXT|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE|HOMEDRIVE|HOMEPATH)$/i.test(k)));
 Object.assign(env,{NODE_ENV:'development',NEXT_TELEMETRY_DISABLED:'1',WELMITY_LOCAL_QA:'true',QA_DB_NAME:s.db,QA_DB_USER:s.login,QA_DB_PASSWORD:s.password,QA_OWNER_TOKEN:s.ownerToken,QA_STAFF_TOKEN:s.staffToken,QA_OTHER_TOKEN:s.otherToken,WELMITY_ADMIN_ORIGIN:origin,WELMITY_WHATSAPP_STAFF_READ_ENABLED:'true',WELMITY_WHATSAPP_ENABLED:'true',WELMITY_WHATSAPP_FREEFORM_ENABLED:'true',WELMITY_WHATSAPP_PUBLIC_ORIGIN:'https://qa.example.invalid',WELMITY_TWILIO_ACCOUNT_SID:'AC'+'a'.repeat(32),WELMITY_TWILIO_API_KEY_SID:'SK'+'b'.repeat(32),WELMITY_TWILIO_API_KEY_SECRET:s.mockSecret,WELMITY_TWILIO_AUTH_TOKEN:s.mockToken,WELMITY_WHATSAPP_FROM:'whatsapp:+99999997',QA_RACE_REQUEST:s.raceRequest,QA_FREEFORM_REQUEST:s.freeformRequest,QA_TIMEOUT_REQUEST:s.timeoutRequest,WELMITY_WHATSAPP_INBOX_KEY:s.inboxKey,WELMITY_WHATSAPP_RECIPIENT_KEY:s.recipientKey});
 const guard=path.join(s.dir,'qa-fetch-guard.cjs').split(path.sep).join('/');env.NODE_OPTIONS='--require "'+guard+'"';
 console.log('L9D QA only: '+origin+' — keep this terminal running, then run --test in a second terminal.');
 const child=spawn(process.execPath,[path.join(s.dir,'node_modules','next','dist','bin','next'),'dev','--webpack','--hostname','127.0.0.1','--port','3101'],{cwd:s.dir,env,stdio:'inherit'});
 child.on('error',()=>{console.error('QA server startup failed');process.exitCode=1});child.on('exit',code=>{process.exitCode=code??0});
}
async function test(){
 const s=load(),logfile=path.join(s.dir,'qa-transport-events.jsonl'),release=path.join(s.dir,'qa-release-race');
 const req=(p,t,init={})=>fetch(origin+p,{...init,redirect:'manual',headers:{...(init.headers??{}),...(t?{cookie:'welmity_admin_session='+t}:{})},signal:AbortSignal.timeout(180000)});
 const send=async(body,t=s.ownerToken,requestOrigin=origin)=>{const r=await req('/api/welmity-whatsapp-live',t,{method:'POST',headers:{'Content-Type':'application/json',Origin:requestOrigin},body:JSON.stringify(body)});return {status:r.status,body:await r.json()}};
 const check=(v,msg)=>{assert(v,msg);console.log('PASS: '+msg)};
 const events=()=>fs.existsSync(logfile)?fs.readFileSync(logfile,'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l)):[];
 const count=()=>events().filter(e=>e.stage==='entered').length;
 const probe=await req('/api/welmity-qa-session?as=owner');
 if(probe.status!==303||!(probe.headers.get('set-cookie')??'').includes('welmity_admin_session='+s.ownerToken+';'))throw Error('Wrong QA server or synthetic login unavailable; no tests sent.');
 if(events().length||fs.existsSync(release)||psql(s.db,"select count(*) from welmity_admin.whatsapp_live_dispatch;")!=='0')throw Error('QA test is one-shot. Stop server, cleanup and prepare before rerunning.');
 const template=(requestId,recipientId=s.contacts[0])=>({action:'send',requestId,recipientId,purpose:'enquiry_acknowledgement'});
 check((await req('/api/welmity-whatsapp-webhook/status',null,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'MessageSid=SM00000000000000000000000000000000&MessageStatus=delivered'})).status===403,'unsigned status callback denied');
 const race=template(s.raceRequest),freeform={action:'send_freeform',requestId:s.freeformRequest,recipientId:s.contacts[1],text:'Synthetic QA freeform'};
 check((await send(race,null)).status===401,'anonymous send denied');
 check((await send(race,s.staffToken)).status===403,'staff send denied');
 check((await send(race,s.ownerToken,'https://qa.example.invalid')).status===403,'cross-origin send denied');
 check((await send(race)).status===409&&count()===0,'release OFF denies send');
 psql(s.db,"update welmity_admin.whatsapp_live_release_control set outbound_enabled=true,daily_limit=25,recipient_daily_limit=3 where singleton;");
 check((await send(race)).status===409&&count()===0,'unconfigured budget denies send');
 const month=psql(s.db,"select date_trunc('month',now() at time zone 'Asia/Kolkata')::date;");
 const budget=await send({action:'save_budget',month,revision:0,cap:10000,template:100,freeform:100});
 check(budget.status===200,'owner configures synthetic reservation budget');
 check((await send(freeform)).status===409,'freeform release OFF denies send');
 psql(s.db,"update welmity_admin.whatsapp_live_inbox_control set freeform_enabled=true where singleton; update welmity_admin.whatsapp_live_callback_control set status_enabled=true where singleton;");
 check((await send(freeform)).status===409,'freeform without verified service window denied');
 psql(s.db,`update welmity_admin.whatsapp_live_conversations set last_verified_inbound_at=date_trunc('milliseconds',now()-interval '1 minute')+interval '123 microseconds',last_verified_inbound_sid='SM${'2'.repeat(32)}' where id='${s.threads[1]}';`);
 check(psql(s.db,`select (last_verified_inbound_at<>date_trunc('milliseconds',last_verified_inbound_at))::text from welmity_admin.whatsapp_live_conversations where id='${s.threads[1]}';`)==='true','verified service-window fixture has sub-millisecond precision');
 let first=send(race);first.catch(()=>{});
 try{
  const deadline=Date.now()+60000;
  while(!events().some(e=>e.request===s.raceRequest&&e.stage==='entered')){
   if(Date.now()>deadline)throw Error('Mock transport not reached; inspect local server output.');
   await new Promise(r=>setTimeout(r,100));
  }
  const competing=await send(template(randomUUID()));
  check(competing.status===409&&count()===1,'concurrent second request blocked during first reservation');
  const replay=await send(race);
  check(replay.status===200&&replay.body.replayed===true&&replay.body.outcome==='reserved'&&count()===1,'in-flight exact replay does not send again');
 }finally{fs.writeFileSync(release,'release');}
 const result=await first;
 check(result.status===200&&result.body.outcome==='accepted'&&result.body.providerStatus==='delivered','early signed delivered callback survives late queued response (HTTP '+result.status+', '+(result.body.outcome??'no outcome')+')');
 for(const stage of ['unsigned','wrong-proof','wrong-phone'])check(events().some(e=>e.request===s.raceRequest&&e.stage===stage&&e.status===403),stage+' callback denied');
 check(events().some(e=>e.request===s.raceRequest&&e.stage==='replay'&&e.status===200),'exact signed callback replay acknowledged');
 check((await send(race)).body.replayed===true&&count()===1,'completed template replay no transport');
 check((await send({...race,recipientId:s.contacts[1]})).status===409,'conflicting template replay denied');
 const fr=await send(freeform);
 check(fr.status===200&&fr.body.outcome==='accepted'&&fr.body.providerStatus==='delivered','freeform recovered despite lost provider response (HTTP '+fr.status+', '+(fr.body.outcome??'no outcome')+')');
 check((await send(freeform)).body.replayed===true&&count()===2,'freeform exact replay no transport');
 check((await send({...freeform,text:'Different synthetic text'})).status===409,'different freeform content rejected for same request');
 const timeout=template(s.timeoutRequest);
 const lost=await send(timeout);
 check(lost.status===202&&lost.body.outcome==='uncertain'&&count()===3,'provider timeout without callback persists uncertain');
 check((await send(template(randomUUID()))).status===409&&count()===3,'unresolved timeout blocks new dispatch');
 check((await send(timeout)).body.replayed===true&&count()===3,'uncertain request replay does not retry');
 const db=psql(s.db,`select (count(*)=3 and count(*) filter(where outcome='accepted' and provider_status='delivered')=2 and count(*) filter(where outcome='uncertain' and provider_message_sid is null)=1 and count(callback_correlation_digest)=3)::text from welmity_admin.whatsapp_live_dispatch;
 select (count(*)=2 and count(*) filter(where provider_status='delivered')=2)::text from welmity_admin.whatsapp_live_dispatch_callback_events;
 select (count(*)=1 and count(*) filter(where body_ciphertext is not null and key_fingerprint is not null)=1)::text from welmity_admin.whatsapp_live_messages where direction='outbound';`);
 check(db==='true\ntrue\ntrue','database final outcomes, callback deduplication and encrypted freeform row');
 check(psql(s.db,`select (d.service_window_verified_at=c.last_verified_inbound_at and d.service_window_verified_at<>date_trunc('milliseconds',d.service_window_verified_at))::text from welmity_admin.whatsapp_live_dispatch d join welmity_admin.whatsapp_live_conversations c on c.recipient_id=d.recipient_id where d.request_id='${s.freeformRequest}';`)==='true','freeform reservation preserves exact verified microsecond timestamp');
 psql(s.db,"update welmity_admin.whatsapp_live_release_control set outbound_enabled=false where singleton; update welmity_admin.whatsapp_live_callback_control set status_enabled=false where singleton; update welmity_admin.whatsapp_live_inbox_control set freeform_enabled=false where singleton;");
 check((await send(template(randomUUID(),s.contacts[1]))).status===409&&count()===3,'release revocation denies new dispatch');
 console.log('PASS: isolated HTTP dispatch regression complete. Actual transport code used; provider HTTP replaced by local synthetic responses. No provider calls.');
}
async function diagnose(){
 const s=load();
 if(fs.readFileSync(path.join(s.dir,'.welmity-qa-marker'),'utf8')!==s.db)throw Error('Missing QA marker');
 if(!/^[0-9a-f-]{36}$/.test(s.threads[1]))throw Error('Invalid QA thread');
 const result=psql(s.db,`select case when last_verified_inbound_at is null then 'window missing' when last_verified_inbound_at<>date_trunc('milliseconds',last_verified_inbound_at) then 'sub-millisecond timestamp present' else 'millisecond-aligned timestamp' end from welmity_admin.whatsapp_live_conversations where id='${s.threads[1]}';`);
 console.log('DIAGNOSTIC: '+result);
 console.log('No data changed. The strict database guard compares the original timestamp with the application reservation.');
}
async function cleanup(){
 const listening=await new Promise(resolve=>{const socket=net.connect(3101,'127.0.0.1');socket.once('connect',()=>{socket.destroy();resolve(true)});socket.once('error',()=>resolve(false));socket.setTimeout(1500,()=>{socket.destroy();resolve(true)});});
 if(listening)throw Error('Stop QA server on port 3101 and close its terminal before cleanup.');
 const s=load();const secrets=[s.password,s.ownerToken,s.staffToken,s.otherToken,s.inboxKey,s.recipientKey,s.mockToken,s.mockSecret];
 psql('postgres',`drop database if exists ${ident(s.db)};\ndrop role if exists ${ident(s.login)};`,secrets);
 if(fs.existsSync(s.dir)){
  if(fs.lstatSync(s.dir).isSymbolicLink())throw Error('QA directory unexpectedly a link; refusing removal');
  // Directory may contain junctions: unlink junctions explicitly before recursive removal.
  for(const n of ['node_modules','public']){const f=path.join(s.dir,n);if(fs.existsSync(f)){if(!fs.lstatSync(f).isSymbolicLink())throw Error('Unexpected non-junction: '+n);try{fs.unlinkSync(f)}catch{if(fs.lstatSync(f).isSymbolicLink())fs.rmdirSync(f);else throw Error('Refusing junction removal');}}}
  fs.rmSync(s.dir,{recursive:true,force:true,maxRetries:5,retryDelay:250});
 }
 fs.unlinkSync(pointer);console.log('PASS: disposable QA database, login, app and state removed.');
}
try{if(mode==='--prepare')await prepare();else if(mode==='--start')start();else if(mode==='--test')await test();else if(mode==='--cleanup')await cleanup();else if(mode==='--diagnose')await diagnose();else throw Error('Use --prepare, --start, --test, --diagnose or --cleanup');}
catch(e){console.error('L9D stopped: '+String(e?.message??e).slice(0,2000));process.exitCode=1}

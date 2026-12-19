import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {spawnSync,spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=process.cwd(),container='supabase_db_welmity-g11-local',base='welmity_whatsapp_qa',port=55322,origin='http://127.0.0.1:3100';
const pointer=path.join(os.tmpdir(),'WELMITY-L9B-qa-state.json');
const mode=process.argv[2];
const sha=s=>createHash('sha256').update(s).digest('hex'),token=()=>randomBytes(32).toString('base64url');
const literal=v=>"'"+String(v).replaceAll("'","''")+"'";
const ident=v=>{if(!/^[a-z0-9_]+$/.test(v))throw Error('Invalid identifier');return '"'+v+'"'};
function docker(args,input,secret=[]){
 const r=spawnSync('docker',args,{input,encoding:'utf8',maxBuffer:8*1024*1024,timeout:120000});
 if(r.status!==0){let m=String(r.stderr||r.error||'Docker failed');for(const k of secret)m=m.replaceAll(k,'[redacted]');throw Error(m.slice(0,2000));}
 return r.stdout.trim();
}
function psql(db,sql,secret=[]){return docker(['exec','-i',container,'psql','-X','-qAt','-U','supabase_admin','-d',db,'-v','ON_ERROR_STOP=1'],sql,secret)}
function load(){
 const s=JSON.parse(fs.readFileSync(pointer,'utf8'));
 if(!/^welmity_waqa_[0-9a-f]{12}$/.test(s.db)||s.login!==s.db+'_login'||s.dir!==path.join(path.dirname(root),s.db)||s.root!==root)throw Error('Invalid QA state or working directory');
 return s;
}
const qaDbCode=`import {Pool,type PoolClient} from 'pg';
let pool:Pool|undefined;
export function adminOrigin(){if(process.env.NODE_ENV!=='development'||process.env.WELMITY_LOCAL_QA!=='true')throw Error('QA guard');return new URL('http://127.0.0.1:3100')}
export function adminPool(){adminOrigin();const database=process.env.QA_DB_NAME??'',user=process.env.QA_DB_USER??'',password=process.env.QA_DB_PASSWORD??'';if(!/^welmity_waqa_[0-9a-f]{12}$/.test(database)||user!==database+'_login'||!password)throw Error('QA DB guard');if(!pool)pool=new Pool({host:'127.0.0.1',port:55322,database,user,password,ssl:false,max:2,connectionTimeoutMillis:5000});return pool}
export async function transaction<T>(fn:(c:PoolClient)=>Promise<T>):Promise<T>{const c=await adminPool().connect();try{await c.query('begin');await c.query('set local role welmity_admin_runtime');await c.query("set local statement_timeout = '8000ms'");const r=await fn(c);await c.query('commit');return r}catch(e){await c.query('rollback').catch(()=>{});throw e}finally{c.release()}}
`;
const qaLoginCode=`import {NextRequest,NextResponse} from 'next/server';
export const dynamic='force-dynamic';
export async function GET(r:NextRequest){
 if(process.env.NODE_ENV!=='development'||process.env.WELMITY_LOCAL_QA!=='true'||r.headers.get('host')!=='127.0.0.1:3100'||!(r.headers.get('sec-fetch-site')===null||['same-origin','none'].includes(r.headers.get('sec-fetch-site')??'')))return new NextResponse(null,{status:404});
 const actor=r.nextUrl.searchParams.get('as');const t=actor==='owner'?process.env.QA_OWNER_TOKEN:actor==='staff'?process.env.QA_STAFF_TOKEN:actor==='other'?process.env.QA_OTHER_TOKEN:undefined;
 if(!t||!/^[-_a-zA-Z0-9]{43}$/.test(t))return new NextResponse(null,{status:400});
 const response=NextResponse.redirect(new URL('/admin','http://127.0.0.1:3100'),303);
 response.cookies.set('welmity_admin_session',t,{httpOnly:true,sameSite:'strict',path:'/',secure:false,maxAge:7200});response.headers.set('Cache-Control','no-store, private');return response;
}
`;
const guardCode=`const original=global.fetch;
if(typeof original==='function')global.fetch=function(input,init){const u=new URL(typeof input==='string'||input instanceof URL?input:input.url);if(u.protocol!=='http:'||!['127.0.0.1','localhost'].includes(u.hostname))return Promise.reject(new Error('QA external fetch blocked'));return original.call(this,input,{...init,redirect:'error'})};
`;
function qaWrite(s,relative,value){const f=path.join(s.dir,relative);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,value,'utf8')}
async function prepare(){
 if(fs.existsSync(pointer))throw Error('Existing QA state; stop server and run --cleanup first.');
 if(!fs.existsSync(path.join(root,'scripts','test-whatsapp-consolidated-qa.sql'))||!fs.existsSync(path.join(root,'node_modules','next','dist','bin','next')))throw Error('Run from installed WELMITY project after L9A.');
 const mapping=docker(['port',container,'5432/tcp']);if(!mapping.includes(':55322'))throw Error('Expected local QA mapping 55322.');
 const clean=psql(base,`select (not exists(select 1 from welmity_admin.whatsapp_live_release_control where outbound_enabled or inbound_enabled or real_contacts_enabled) and not exists(select 1 from welmity_admin.whatsapp_live_inbox_control where enabled or freeform_enabled) and not exists(select 1 from welmity_admin.whatsapp_live_callback_control where inbound_enabled or status_enabled) and not exists(select 1 from welmity_admin.whatsapp_live_recipients) and not exists(select 1 from welmity_admin.whatsapp_live_conversations) and not exists(select 1 from welmity_admin.whatsapp_live_dispatch) and not exists(select 1 from welmity_admin.whatsapp_live_messages) and to_regclass('welmity_admin.whatsapp_live_unknown_contacts') is null and to_regclass('welmity_admin.whatsapp_live_role_permissions') is null)::text;`);
 if(clean!=='true')throw Error('Base QA DB is not clean with release flags OFF. No changes made.');
 const db='welmity_waqa_'+randomBytes(6).toString('hex'),login=db+'_login',dir=path.join(path.dirname(root),db);
 if(fs.existsSync(dir))throw Error('QA clone directory exists.');
 if(psql('postgres',`select (exists(select 1 from pg_database where datname=${literal(db)}) or exists(select 1 from pg_roles where rolname=${literal(login)}))::text;`)!=='false')throw Error('QA database or role name already exists.');
 const s={root,db,login,dir,password:token(),inboxKey:token(),recipientKey:token(),ownerToken:token(),staffToken:token(),otherToken:token(),owner:randomUUID(),staff:randomUUID(),other:randomUUID(),staffRole:randomUUID(),ownerRole:randomUUID(),contacts:[randomUUID(),randomUUID()],threads:[randomUUID(),randomUUID()]};
 const secrets=[s.password,s.ownerToken,s.staffToken,s.otherToken,s.inboxKey,s.recipientKey];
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
  qaWrite(s,'src/lib/server/whatsapp-live-transport.ts',"type Result={messageSid:string;status:string};\nexport async function sendLiveOperationalTemplate(_to:string,_sid:string,_request:string,_proof:string):Promise<Result>{throw Error('QA transport blocked')}\nexport async function sendLiveFreeform(_to:string,_text:string,_verified:string,_request:string,_proof:string):Promise<Result>{throw Error('QA transport blocked')}\n");
  qaWrite(s,'src/app/api/welmity-qa-session/route.ts',qaLoginCode);
  qaWrite(s,'qa-fetch-guard.cjs',guardCode);
  qaWrite(s,'.welmity-qa-marker',db);
  console.log('PASS: isolated clone prepared, synthetic sessions and messages only. No production source changed. Next: --start');
 }catch(e){console.error('Preparation failed; run --cleanup to remove disposable QA resources.');throw e;}
}
function start(){
 const s=load();if(fs.readFileSync(path.join(s.dir,'.welmity-qa-marker'),'utf8')!==s.db)throw Error('Missing QA marker');
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|SYSTEMROOT|WINDIR|TEMP|TMP|USERPROFILE|APPDATA|LOCALAPPDATA|COMSPEC|PATHEXT|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE|HOMEDRIVE|HOMEPATH)$/i.test(k)));
 Object.assign(env,{NODE_ENV:'development',NEXT_TELEMETRY_DISABLED:'1',WELMITY_LOCAL_QA:'true',QA_DB_NAME:s.db,QA_DB_USER:s.login,QA_DB_PASSWORD:s.password,QA_OWNER_TOKEN:s.ownerToken,QA_STAFF_TOKEN:s.staffToken,QA_OTHER_TOKEN:s.otherToken,WELMITY_ADMIN_ORIGIN:origin,WELMITY_WHATSAPP_STAFF_READ_ENABLED:'true',WELMITY_WHATSAPP_ENABLED:'false',WELMITY_WHATSAPP_FREEFORM_ENABLED:'false',WELMITY_WHATSAPP_INBOX_KEY:s.inboxKey,WELMITY_WHATSAPP_RECIPIENT_KEY:s.recipientKey});
 const guard=path.join(s.dir,'qa-fetch-guard.cjs').split(path.sep).join('/');env.NODE_OPTIONS='--require "'+guard+'"';
 console.log('QA only: '+origin+' — use a separate browser profile or Incognito window.');
 const child=spawn(process.execPath,[path.join(s.dir,'node_modules','next','dist','bin','next'),'dev','--webpack','--hostname','127.0.0.1','--port','3100'],{cwd:s.dir,env,stdio:'inherit'});
 child.on('error',()=>{console.error('QA server startup failed');process.exitCode=1});child.on('exit',code=>{process.exitCode=code??0});
}
async function test(){
 const s=load();const req=(p,t,init={})=>fetch(origin+p,{...init,redirect:'manual',headers:{...(init.headers??{}),...(t?{cookie:'welmity_admin_session='+t}:{})},signal:AbortSignal.timeout(120000)});
 const check=(v,msg)=>{assert(v,msg);console.log('PASS: '+msg)};
 const probe=await req('/api/welmity-qa-session?as=staff');
 if(probe.status!==303||!(probe.headers.get('set-cookie')??'').includes('welmity_admin_session='+s.staffToken+';'))throw Error('Wrong QA server or synthetic login unavailable; no API tests sent.');
 const session=async(t)=>(await req('/api/welmity-admin',t)).json();
 const list=async(t)=>{const r=await req('/api/welmity-whatsapp-assigned',t);return {status:r.status,body:await r.json()}};
 check((await req('/api/welmity-whatsapp-assigned')).status===401,'anonymous API denied');
 check((await session(s.staffToken)).actor?.whatsapp_staff_read===true,'staff session capability');
 check((await session(s.ownerToken)).actor?.whatsapp_staff_read===false,'owner delegated capability OFF');
 const a=await list(s.staffToken),b=await list(s.otherToken);
 check(a.status===200&&a.body.items.length===1&&a.body.items[0].id===s.threads[0],'staff own assigned list');
 check(b.status===200&&b.body.items.length===1&&b.body.items[0].id===s.threads[1],'other staff own assigned list');
 const own=await req('/api/welmity-whatsapp-assigned?conversation='+s.threads[0],s.staffToken),v=await own.json();
 check(own.status===200&&v.messages.length===1&&v.messages[0].text==='Synthetic QA message Alpha','server authenticated decryption');
 check(!/(body_ciphertext|key_fingerprint|provider_message_sid|phone_ciphertext|phone_digest)/.test(JSON.stringify(v)),'no raw identity or ciphertext projection');
 check((await req('/api/welmity-whatsapp-assigned?conversation='+s.threads[1],s.staffToken)).status===404,'cross staff detail denied');
 check((await req('/api/welmity-whatsapp-live?view=inbox',s.staffToken)).status===403,'owner inbox inaccessible to staff');
 check((await req('/api/welmity-whatsapp-assigned',s.ownerToken)).status===403,'owner uses separate API');
 check((await req('/api/welmity-whatsapp-assigned',s.staffToken,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status===405,'staff mutation route absent');
 try{
  psql(s.db,"update welmity_admin.whatsapp_live_inbox_control set staff_read_enabled=false where singleton;");
  check((await session(s.staffToken)).actor?.whatsapp_staff_read===false,'gate revocation hides capability');
  check((await req('/api/welmity-whatsapp-assigned',s.staffToken)).status===403,'gate revocation blocks list');
  check((await req('/api/welmity-whatsapp-assigned?conversation='+s.threads[0],s.staffToken)).status===404,'gate revocation blocks detail');
 }finally{psql(s.db,"update welmity_admin.whatsapp_live_inbox_control set staff_read_enabled=true where singleton;")}
 check(psql(s.db,"select count(*) from welmity_admin.whatsapp_live_dispatch;")==='0','no dispatch records');
 console.log('PASS: local HTTP regression completed. Browser interaction still requires manual verification.');
}
function cleanup(){
 const s=load();const secrets=[s.password,s.ownerToken,s.staffToken,s.otherToken,s.inboxKey,s.recipientKey];
 psql('postgres',`drop database if exists ${ident(s.db)};\ndrop role if exists ${ident(s.login)};`,secrets);
 if(fs.existsSync(s.dir)){
  if(fs.lstatSync(s.dir).isSymbolicLink())throw Error('QA directory unexpectedly a link; refusing removal');
  // Directory may contain junctions: unlink junctions explicitly before recursive removal.
  for(const n of ['node_modules','public']){const f=path.join(s.dir,n);if(fs.existsSync(f)){if(!fs.lstatSync(f).isSymbolicLink())throw Error('Unexpected non-junction: '+n);try{fs.unlinkSync(f)}catch{if(fs.lstatSync(f).isSymbolicLink())fs.rmdirSync(f);else throw Error('Refusing junction removal');}}}
  fs.rmSync(s.dir,{recursive:true,force:true});
 }
 fs.unlinkSync(pointer);console.log('PASS: disposable QA database, login, app and state removed.');
}
try{if(mode==='--prepare')await prepare();else if(mode==='--start')start();else if(mode==='--test')await test();else if(mode==='--cleanup')cleanup();else throw Error('Use --prepare, --start, --test or --cleanup');}
catch(e){console.error('L9B stopped: '+String(e?.message??e).slice(0,2000));process.exitCode=1}

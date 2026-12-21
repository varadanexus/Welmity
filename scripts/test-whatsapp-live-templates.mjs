// No application DB connection: a new, disposable loopback PostgreSQL cluster only.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {NextRequest} from 'next/server.js';
import pg from 'pg';
const docker=(...args)=>execFileSync('docker',args,{encoding:'utf8',timeout:60000}).trim();
const name='welmity-l12b-'+randomBytes(6).toString('hex');
const password=randomBytes(24).toString('hex');
const sql=path=>readFileSync(new URL('../supabase/migrations/'+path,import.meta.url),'utf8');
const sid=n=>'HX'+n.toString(16).padStart(32,'0');
const account='AC'+'a'.repeat(32),origin='http://localhost';
Object.assign(process.env,{WELMITY_TWILIO_ACCOUNT_SID:account,WELMITY_TWILIO_API_KEY_SID:'SK'+'b'.repeat(32),WELMITY_TWILIO_API_KEY_SECRET:'fixture',WELMITY_TWILIO_WHATSAPP_CONTENT_SID:sid(6),WELMITY_WHATSAPP_FROM:'whatsapp:+12025550111'});
const endpoint='https://content.twilio.com/v1/ContentAndApprovals';
const row=n=>({sid:sid(n),friendly_name:'Example '+n,account_sid:account,language:'en',variables:{1:'private sample'},types:{'twilio/text':{body:'Hello {{1}}'}},approval_requests:{status:'approved',name:'example_'+n,category:n===7?'AUTHENTICATION':'UTILITY'}});
const page=(contents,more=false)=>Response.json({contents,meta:{next_page_url:more?endpoint+'?PageToken=next':null}});
let calls=0,queue=[];
globalThis.fetch=async (url,init)=>{
 calls++;assert.equal(init.method,'GET');assert.equal(init.redirect,'error');assert.equal(new URL(url).origin,'https://content.twilio.com');
 assert.ok(init.signal);const next=queue.shift();assert.ok(next);return typeof next==='function'?next(init.signal):next;
};
const hash=s=>createHash('sha256').update(s).digest('hex');
const token='owner-fixture';
const request=(method='GET',session=token,site=origin,query='')=>new NextRequest(origin+'/api/welmity-whatsapp-templates'+query,{method,headers:{cookie:'welmity_admin_session='+session,origin:site,'x-welmity-action':'sync'}});
const image='public.ecr.aws/supabase/postgres:17.12.0.006';
docker('run','--rm','--pull=never','-d','--name',name,'-p','127.0.0.1::5432','--user','postgres','--entrypoint','bash',image,'-c',`initdb -D /tmp/qa -U postgres -A scram-sha-256 --pwfile=<(echo ${password}) >/dev/null && echo "host all all 0.0.0.0/0 scram-sha-256" >> /tmp/qa/pg_hba.conf && exec postgres -D /tmp/qa -h '*' -k /tmp`);
let pool;
try{
 const port=Number(docker('port',name,'5432/tcp').split(':').pop());assert.ok(port>0);
 pool=new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false,connectionTimeoutMillis:1800});
 const deadline=Date.now()+25000;
 while(true){
  try{await pool.query('select 1');break}
  catch{if(Date.now()>deadline)throw Error('Disposable PostgreSQL did not become ready');await new Promise(r=>setTimeout(r,500))}
 }
 const ownerFn=sql('20261218223000_welmity_whatsapp_final_live.sql').match(/create or replace function welmity_admin.whatsapp_live_owner\(\)[\s\S]+?\$fn\$;/i)[0];
 await pool.query(`create schema welmity_admin; set search_path=welmity_admin,public;
  create role anon;create role authenticated;create role service_role;create role welmity_admin_runtime;
  create table roles(id int primary key,is_owner boolean);insert into roles values(1,true),(2,false);
  create table users(id uuid primary key default gen_random_uuid(),role_id int,active boolean default true,must_change_password boolean default false);
  insert into users(role_id) values(1),(2);
  create table sessions(token_hash text,user_id uuid,expires_at timestamptz);
  insert into sessions select case when role_id=1 then '${hash(token)}' else '${hash('staff')}' end,id,now()+interval '1 hour' from users;
  create table whatsapp_operational_templates(content_sid text,purpose text);
  grant usage on schema welmity_admin to welmity_admin_runtime,anon;
  grant select on all tables in schema welmity_admin to welmity_admin_runtime;
  ${ownerFn}`);
 const mappings=['enquiry_acknowledgement','callback_coordination','appointment_coordination','travel_coordination','partner_coordination'];
 for(const [i,purpose] of mappings.entries())await pool.query('insert into welmity_admin.whatsapp_operational_templates values($1,$2)',[sid(i+1),purpose]);
 await pool.query(sql('20261220230000_welmity_whatsapp_live_templates.sql'));
 await pool.query(sql('20261221010000_welmity_whatsapp_template_drafts.sql'));
 const live=sql('20261218223000_welmity_whatsapp_final_live.sql'),ops=sql('20261220150000_welmity_whatsapp_operations_control.sql');
 await pool.query(`alter table welmity_admin.users add column display_name text default 'QA Owner';
  ${live.slice(live.indexOf('create table if not exists welmity_admin.whatsapp_live_release_control'),live.indexOf('create table if not exists welmity_admin.whatsapp_live_recipients'))}
  alter table welmity_admin.whatsapp_live_release_control enable row level security;
  grant select on welmity_admin.whatsapp_live_release_control to welmity_admin_runtime;
  ${live.slice(live.indexOf('create policy whatsapp_live_control_read'),live.indexOf('drop policy if exists whatsapp_live_recipients_read'))}
  ${ops.slice(0,ops.indexOf('-- Only called after signature'))}
  update welmity_admin.whatsapp_live_release_control set master_enabled=false,template_enabled=false,daily_limit=44;`);
 await pool.query(sql('20261221020000_welmity_whatsapp_template_control.sql'));
 await pool.query(sql('20261221050000_welmity_whatsapp_approval_recovery.sql'));
 globalThis.qaTransaction=async fn=>{
  const c=await pool.connect();try{await c.query('begin;set local role welmity_admin_runtime');const value=await fn(c);await c.query('commit');return value}
  catch(e){await c.query('rollback');throw e}finally{c.release()}
 };
 registerHooks({resolve(s,context,next){
  if(s.endsWith('/admin/db'))return {shortCircuit:true,url:'data:text/javascript,export const transaction=globalThis.qaTransaction,adminOrigin=()=>new URL("http://localhost")'};
  if(s==='next/server')return next('next/server.js',context);
  return next(s.startsWith('.')&&!/\.(ts|mjs)$/.test(s)?s+'.ts':s,context);
 }});
 const {GET,POST}=await import('../src/app/api/welmity-whatsapp-templates/route.ts');
 const get=async()=>{const r=await GET(request());assert.equal(r.status,200);return r.json()};
 const sync=async(...responses)=>{queue=responses;return POST(request('POST'))};
 for(const session of ['','staff']){assert.equal((await GET(request('GET',session))).status,403);assert.equal((await POST(request('POST',session))).status,403)}
 assert.equal((await POST(request('POST',token,'https://invalid.example'))).status,403);assert.equal(calls,0);
 const first=()=>page([1,2,3].map(row),true),last=()=>page([4,5,6,7].map(row));
 assert.equal((await sync(first(),last())).status,200);
 const baseline=await get();assert.equal(baseline.items.length,5);assert.deepEqual(baseline.items.map(t=>t.purpose),mappings);
 assert.equal((await sync(first(),last())).status,200);assert.ok((await get()).items.every(t=>t.revision===1));
 const previous=await get();
 const fragment=Response.json({contents:[row(1)],meta:{next_page_url:null}},{status:206});
 assert.equal((await (await sync(fragment)).json()).error,'invalid_response');
 assert.equal((await (await sync(page([]),Response.json({sid:sid(6),account_sid:'wrong'}))).json()).error,'account_mismatch');
 assert.equal((await get()).success,previous.success);
 assert.equal((await sync(page([]),Response.json({sid:sid(6),account_sid:account}))).status,200);
 const empty=await get();assert.equal(empty.items.length,5);assert.ok(empty.items.every(t=>t.missing));
 assert.equal((await sync(first(),last())).status,200);
 for(const [response,reason] of [[page([row(1)]),'duplicate'],[Response.json({contents:[]}),'invalid_response'],[page([{...row(8),account_sid:'wrong'}]),'account_mismatch'],[new Response(null,{status:429}),'rate_limited'],[Response.json({contents:[row(8)],meta:{next_page_url:'https://other.example/'}}),'invalid_response'],[()=>{throw new DOMException('timeout','TimeoutError')},'unavailable']]){
  assert.equal((await (await sync(first(),response)).json()).error,reason);
  assert.deepEqual((await get()).items.map(x=>[x.id,x.revision]),baseline.items.map(x=>[x.id,x.revision]));
 }
 let release,entered;const waiting=new Promise(r=>entered=r),blocked=new Promise(r=>release=r);
 const one=sync(()=>{entered();return blocked});await waiting;assert.equal((await POST(request('POST'))).status,409);release(page([row(1)]));assert.equal((await one).status,200);
 assert.equal((await get()).items.filter(t=>t.missing).length,4);
 const changed=row(1);changed.approval_requests.status='paused';changed.approval_requests.category='MARKETING';changed.types['twilio/text'].body='Updated {{1}}';
 assert.equal((await sync(page([changed]))).status,200);
 const detail=await (await GET(request('GET',token,origin,'?id='+baseline.items[0].id))).json();
 assert.deepEqual(detail.history.map(h=>[h.revision,h.status,h.category]),[[2,'paused','marketing'],[1,'approved','utility']]);
 assert.ok(!JSON.stringify(detail).includes('private sample'));
 const original=await get();
 await pool.query(`alter table welmity_admin.whatsapp_live_template_versions add constraint fixture_interrupt check(revision<3)`);
 assert.equal((await sync(page([row(1),row(9)]))).status,502);
 const rollback=await get();assert.equal(rollback.success,original.success);assert.deepEqual(rollback.items,original.items);
 const partial=row(1);delete partial.approval_requests.category;
 assert.equal((await (await sync(page([partial]))).json()).error,'invalid_response');
 const draft={...row(8),approval_requests:null};
 assert.equal((await sync(page([draft]))).status,200);
 assert.equal((await get()).items.find(t=>t.sid===sid(8)).status,'unknown');
 const media={...row(9),types:{'twilio/media':{body:'View {{2}}',media:['https://fixture.invalid/one']}}};
 assert.equal((await sync(page([media]))).status,200);
 media.types['twilio/media'].media[0]='https://fixture.invalid/two';
 assert.equal((await sync(page([media]))).status,200);
 const version=(await get()).items.find(t=>t.sid===sid(9));assert.equal(version.revision,2);
 const safe=await (await GET(request('GET',token,origin,'?id='+version.id))).json();
 assert.ok(!JSON.stringify(safe).includes('fixture.invalid'));assert.equal(safe.items[0].detail.components[0].media,1);
 assert.equal((await sync(async()=>{await pool.query('update welmity_admin.users set active=false where role_id=1');return page([row(10)])})).status,403);
 await pool.query('update welmity_admin.users set active=true where role_id=1');
 assert.ok(!(await get()).items.some(t=>t.sid===sid(10)));
 const tx=globalThis.qaTransaction;
 // Advance the abandoned lease from the revoked-owner fixture past its normal recovery window.
 await pool.query("update welmity_admin.whatsapp_live_template_sync_events set started_at=now()-interval '2 minutes' where outcome='running'");
 await (await import('./test-whatsapp-template-builder.mjs')).testBuilder({GET,POST,NextRequest,origin,token,pool,tx,account,sid,endpoint,request});
 for(const table of ['whatsapp_live_templates','whatsapp_live_template_versions','whatsapp_live_template_sync_events']){
  assert.equal((await tx(c=>c.query('select * from welmity_admin.'+table))).rowCount,0);
  await assert.rejects(tx(c=>c.query('delete from welmity_admin.'+table)),{code:'42501'});
 }
 await assert.rejects(tx(c=>c.query('update welmity_admin.whatsapp_live_template_versions set revision=4')),{code:'42501'});
 await assert.rejects(pool.query('insert into welmity_admin.whatsapp_live_templates(binding,content_sid,revision,last_sync) select binding,content_sid,1,last_sync from welmity_admin.whatsapp_live_templates limit 1'),{code:'23505'});
 console.log('PASS: disposable PostgreSQL migration, RLS, owner-only route, origin, immutability, uniqueness, pagination, idempotence, overlap, OTP isolation, five mappings, provider failures, stale retention and version history');
}finally{await pool?.end();docker('stop','-t','1',name)}
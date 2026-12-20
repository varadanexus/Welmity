import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
// Final WhatsApp local regression. Only explicit offline tests and named local Docker QA DB.
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!(/WELMITY|TWILIO|SUPABASE|DATABASE_URL|PGPASSWORD|NETLIFY|API_KEY|AUTH_TOKEN|NODE_OPTIONS/i.test(k))));
const container='supabase_db_welmity-g11-local',base='welmity_whatsapp_qa';
const report=path.join(os.tmpdir(),'WELMITY-L9E-final-regression.txt');
const lines=[];let passed=0,failed=0;
function record(m){console.log(m);lines.push(m);}
function run(label,command,args,input,timeout=120000){
 const r=spawnSync(command,args,{input,encoding:'utf8',env,timeout,maxBuffer:8*1024*1024});
 const output=(r.stdout??'')+'\n'+(r.stderr??'')+(r.error?'\n'+r.error.message:'');
 lines.push('\n=== '+label+' ===\n'+output);
 if(r.status!==0||r.error){failed++;record('FAIL: '+label+' (exit '+String(r.status??'timeout/error')+')');return false;}
 passed++;record('PASS: '+label);return true;
}
function localSql(label,q){return run(label,'docker',['exec','-i',container,'psql','-X','-qAt','-U','supabase_admin','-d',base,'-v','ON_ERROR_STOP=1'],q,180000);}
const cleanSql=`do $qa$ begin
 if current_database()<>'welmity_whatsapp_qa' then raise exception 'QA only';end if;
 if not exists(select 1 from welmity_admin.whatsapp_live_release_control where singleton and not outbound_enabled and not inbound_enabled and not real_contacts_enabled)
 or not exists(select 1 from welmity_admin.whatsapp_live_callback_control where singleton and not inbound_enabled and not status_enabled)
 or not exists(select 1 from welmity_admin.whatsapp_live_inbox_control where singleton and not enabled and not freeform_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_recipients)
 or exists(select 1 from welmity_admin.whatsapp_live_conversations)
 or exists(select 1 from welmity_admin.whatsapp_live_messages)
 or exists(select 1 from welmity_admin.whatsapp_live_dispatch)
 or to_regclass('welmity_admin.whatsapp_live_unknown_contacts') is not null
 or to_regclass('welmity_admin.whatsapp_live_monthly_budgets') is not null
 or to_regclass('welmity_admin.whatsapp_live_role_permissions') is not null
 or to_regclass('welmity_admin.whatsapp_live_dispatch_review_events') is not null
 or to_regclass('welmity_admin.whatsapp_live_dispatch_callback_events') is not null
 then raise exception 'Base QA unexpectedly changed or flags not OFF';end if;
 end $qa$;`;
const tests=[
 'test-whatsapp-operational-recipients.mjs','test-whatsapp-operations.mjs',
 'test-whatsapp-provider-probe.mjs','test-whatsapp-navigation.mjs','test-whatsapp-register.mjs',
 'test-whatsapp-readiness.mjs','test-whatsapp-live-callbacks.mjs','test-whatsapp-final-live.mjs',
 'test-whatsapp-inbound-webhook-hardening.mjs','test-whatsapp-inbound-route.mjs',
 'test-whatsapp-inbound.mjs','test-whatsapp-webhook-security.mjs','test-whatsapp-unknown-contacts-schema.mjs',
 'test-whatsapp-unknown-capture.mjs','test-whatsapp-unknown-review.mjs','test-whatsapp-unknown-contacts-ui.mjs',
 'test-whatsapp-live-usage.mjs','test-whatsapp-live-budget.mjs','test-whatsapp-live-retention.mjs',
 'test-whatsapp-live-content-removal.mjs','test-whatsapp-live-retention-execution.mjs',
 'test-whatsapp-live-role-permissions.mjs','test-whatsapp-staff-read.mjs','test-whatsapp-staff-navigation.mjs',
 'test-whatsapp-dispatch-review.mjs','test-whatsapp-dispatch-correlation.mjs'
];
const suffixes=['_welmity_whatsapp_dispatch_review.sql','_welmity_whatsapp_dispatch_correlation.sql'];
const files=()=>fs.readdirSync('supabase/migrations');
function migrationName(suffix){const m=files().filter(n=>/^\d{14}_welmity_whatsapp_[a-z_]+\.sql$/.test(n)&&n.endsWith(suffix));assert.equal(m.length,1,'Expected unique '+suffix);return m[0];}
function migration(n){assert(/^\d{14}_welmity_whatsapp_[a-z_]+\.sql$/.test(n),'Unexpected migration filename');const s=fs.readFileSync(path.join('supabase','migrations',n),'utf8').replace(/\r\n/g,'\n');assert(!/^\s*\\/m.test(s),'Unexpected psql directive in migration '+n);return s;}
function resolveSql(file,expected,fullChain=false){
 let sql=fs.readFileSync(path.join('scripts',file),'utf8').replace(/\r\n/g,'\n');
 const pattern=/^\\ir \.\.\/supabase\/migrations\/([0-9]{14}_welmity_whatsapp_[a-z_]+\.sql)\s*$/gm;
 const names=[...sql.matchAll(pattern)].map(m=>m[1]);
 assert.equal(names.length,expected,'Migration count mismatch in '+file);assert.equal(new Set(names).size,expected,'Duplicate migration in '+file);
 assert(names.every((n,i)=>i===0||n>names[i-1]),'Migration order mismatch in '+file);
 if(fullChain){
  const review=migrationName(suffixes[0]),corr=migrationName(suffixes[1]);
  assert(review>names.at(-1)&&corr>review,'L9 migration order mismatch');
  const last=names.at(-1);
  sql=sql.replace('\\ir ../supabase/migrations/'+last,'\\ir ../supabase/migrations/'+last+'\n\\ir ../supabase/migrations/'+review+'\n\\ir ../supabase/migrations/'+corr);
  const marker='rollback;\n';
  assert.equal(sql.split(marker).length,2,'Expected single rollback anchor');
  sql=sql.replace(marker,`do $qa$ begin
   if not exists(select 1 from pg_index where indexrelid='welmity_admin.whatsapp_live_dispatch_one_unresolved'::regclass and indisunique and indisvalid)
     or not exists(select 1 from pg_index where indexrelid='welmity_admin.whatsapp_live_dispatch_callback_digest'::regclass and indisunique and indisvalid)
     or has_function_privilege('welmity_admin_runtime','welmity_admin.whatsapp_live_ingest_status(text,text,text)','EXECUTE')
     or has_function_privilege('welmity_admin_runtime','welmity_admin.whatsapp_live_status_apply(text,text)','EXECUTE')
     or not has_function_privilege('welmity_admin_runtime','welmity_admin.whatsapp_live_correlate_status(uuid,text,text,text,text,text)','EXECUTE')
     or has_function_privilege('anon','welmity_admin.whatsapp_live_correlate_status(uuid,text,text,text,text,text)','EXECUTE')
     or has_table_privilege('welmity_admin_runtime','welmity_admin.whatsapp_live_dispatch_callback_events','INSERT')
     then raise exception 'Full chain dispatch security invariant failed';end if;
   raise notice 'PASS: complete 14-migration chain, correlation grants and unique guards';
  end $qa$;
  rollback;
`);
 }
 sql=sql.replace(pattern,(_,n)=>'\n-- Local migration '+n+'\n'+migration(n)+'\n');
 assert(!/^\s*\\ir\b/m.test(sql),'Unresolved include in '+file);
 assert(/\bbegin;/i.test(sql)&&/\brollback;/i.test(sql),'QA rollback required');
 return sql;
}
try{
 record('WELMITY L9E — final local WhatsApp regression');
 assert(!fs.existsSync(path.join(os.tmpdir(),'WELMITY-L9D-qa-state.json')),'Stop L9D server and run its --cleanup first');
 assert(!fs.existsSync(path.join(os.tmpdir(),'WELMITY-L9B-qa-state.json')),'Stop L9B server and clean its state first');
 const route=fs.readFileSync('src/app/api/welmity-whatsapp-live/route.ts','utf8');
 assert(route.includes('last_verified_inbound_at::text as last_verified_inbound_at,welmity_admin.whatsapp_service_window_open'),'L9D.1 precision fix missing');
 const mapping=spawnSync('docker',['port',container,'5432/tcp'],{encoding:'utf8',env,timeout:15000});
 assert(mapping.status===0&&mapping.stdout.includes(':55322'),'Expected local Docker QA container on 55322');
 const suite=[
 ['L10C.5D1 inbound verification recovery SQL','test-whatsapp-inbound-verification-retry-qa.sql',3,false],
 ['Integrated 14-migration chain + L9A regression','test-whatsapp-consolidated-qa.sql',12,true],
 ['L9C.1 dispatch review SQL','test-whatsapp-dispatch-review-qa.sql',1,false],
 ['L9C.2 correlated callback SQL','test-whatsapp-dispatch-correlation-qa.sql',2,false]
 ].map(([label,file,n,full])=>[label,resolveSql(file,n,full)]);
 assert(localSql('Base QA clean and release flags OFF before tests',cleanSql),'Local base guard failed');
 for(const f of tests)run(f,process.execPath,['--experimental-strip-types',path.join('scripts',f)],undefined,90000);
 run('TypeScript typecheck',process.execPath,[path.join('node_modules','typescript','bin','tsc'),'--noEmit'],undefined,180000);
 run('Git diff whitespace check','git',['--no-pager','diff','--check']);
 for(const [label,q] of suite){if(!localSql(label,q))break;}
 // Concurrency runner uses its own isolated database, already validated in L9C.2.
 if(failed===0)run('L9C.2 concurrent dispatch/callback transaction QA',process.execPath,['run-whatsapp-dispatch-concurrency-qa.mjs'],undefined,240000);
 localSql('Base QA clean and release flags OFF after tests',cleanSql);
}catch(e){failed++;record('STOP: '+String(e?.message??e));}
finally{record('RESULT: '+passed+' passed; '+failed+' failed.');record('Local static and DB regression only; L9D HTTP validated separately. No production deployment or actual provider calls.');fs.writeFileSync(report,lines.join('\n')+'\n','utf8');console.log('REPORT: '+report);if(failed)process.exitCode=1;}

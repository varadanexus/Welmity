import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
// Explicit allowlist of previously established static/synthetic/mock-only test scripts.
// No package install, remote DB, app startup, deployment or live provider requests.
const tests=[
 'test-whatsapp-operational-recipients.mjs','test-whatsapp-operations.mjs',
 'test-whatsapp-provider-probe.mjs','test-whatsapp-navigation.mjs',
 'test-whatsapp-register.mjs','test-whatsapp-readiness.mjs',
 'test-whatsapp-live-callbacks.mjs','test-whatsapp-final-live.mjs',
 'test-whatsapp-inbound.mjs','test-whatsapp-webhook-security.mjs',
 'test-whatsapp-unknown-contacts-schema.mjs','test-whatsapp-unknown-capture.mjs',
 'test-whatsapp-unknown-review.mjs','test-whatsapp-unknown-contacts-ui.mjs',
 'test-whatsapp-live-usage.mjs','test-whatsapp-live-budget.mjs',
 'test-whatsapp-live-retention.mjs','test-whatsapp-live-content-removal.mjs',
 'test-whatsapp-live-retention-execution.mjs','test-whatsapp-live-role-permissions.mjs',
 'test-whatsapp-staff-read.mjs','test-whatsapp-staff-navigation.mjs'
];
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!(/WELMITY|TWILIO|SUPABASE|DATABASE_URL|PGPASSWORD|NETLIFY|API_KEY|AUTH_TOKEN/i.test(k))));
const lines=[];let passed=0,failed=0;
const record=s=>{console.log(s);lines.push(s)};
record('WELMITY L9A — WhatsApp consolidated offline regression');
for(const test of tests){
 const file=path.join('scripts',test);
 if(!fs.existsSync(file)){record('FAIL (missing): '+test);failed++;continue;}
 const result=spawnSync(process.execPath,['--experimental-strip-types',file],{encoding:'utf8',env,timeout:90000,maxBuffer:2*1024*1024});
 const output=(result.stdout??'')+'\n'+(result.stderr??'');
 lines.push('\n=== '+test+' ===\n'+output);
 if(result.status===0&&!result.error){passed++;record('PASS: '+test)}
 else{failed++;record('FAIL: '+test+' (exit '+String(result.status??'timeout/error')+')');if(result.error)lines.push(result.error.message)}
}
record('RESULT: '+passed+'/'+tests.length+' PASS; '+failed+' failed/missing');
record('Static and synthetic tests only; SQL and browser checks are separate.');
const report=path.join(os.tmpdir(),'WELMITY-L9A-regression.txt');
fs.writeFileSync(report,lines.join('\n')+'\n','utf8');console.log('REPORT: '+report);
if(failed)process.exitCode=1;

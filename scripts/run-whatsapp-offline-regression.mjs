// Explicit allowlist: NEVER glob test-whatsapp-*.mjs because a live test exists.
import {spawnSync} from 'node:child_process';
const tests=[
 'test-whatsapp-readiness.mjs',
 'test-whatsapp-dashboard.mjs',
 'test-whatsapp-register.mjs',
 'test-whatsapp-navigation.mjs',
 'test-whatsapp-composer.mjs',
 'test-whatsapp-inbound.mjs',
 'test-whatsapp-history.mjs',
 'test-whatsapp-consent.mjs',
 'test-whatsapp-provider-probe.mjs',
 'test-whatsapp-operations.mjs',
 'test-whatsapp-operational-recipients.mjs',
 'test-whatsapp-operational-template-checks.mjs',
 'test-whatsapp-webhook-security.mjs',
 'test-whatsapp-dispatch-rehearsal.mjs',
 'test-whatsapp-release-review.mjs'
];
for(const test of tests){
 console.log('\n--- '+test+' ---');
 const r=spawnSync(process.execPath,['--experimental-strip-types','scripts/'+test],{stdio:'inherit'});
 if(r.error||r.status!==0){console.error('FAIL: '+test);process.exit(1);}
}
console.log('\nPASS: '+tests.length+' explicitly allowlisted offline WhatsApp regression tests. No live test invoked.');

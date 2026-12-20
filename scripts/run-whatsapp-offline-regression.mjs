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
 'test-whatsapp-release-review.mjs',
 'test-whatsapp-attachment-crypto.mjs',
 'test-whatsapp-attachment-route.mjs',
 'test-whatsapp-customer-profile-crypto.mjs',
 'test-whatsapp-directory-matching.mjs',
 'test-whatsapp-dispatch-correlation.mjs',
 'test-whatsapp-dispatch-review.mjs',
 'test-whatsapp-final-live.mjs',
 'test-whatsapp-inbound-route.mjs',
 'test-whatsapp-inbound-webhook-hardening.mjs',
 'test-whatsapp-inbox-acknowledgements.mjs',
 'test-whatsapp-inbox-polling.mjs',
 'test-whatsapp-live-budget.mjs',
 'test-whatsapp-live-callbacks.mjs',
 'test-whatsapp-live-content-removal.mjs',
 'test-whatsapp-live-retention-execution.mjs',
 'test-whatsapp-live-retention.mjs',
 'test-whatsapp-live-role-permissions.mjs',
 'test-whatsapp-live-usage.mjs',
 'test-whatsapp-messaging.mjs',
 'test-whatsapp-pdf-preview.mjs',
 'test-whatsapp-staff-navigation.mjs',
 'test-whatsapp-staff-read.mjs',
 'test-whatsapp-unknown-capture.mjs',
 'test-whatsapp-unknown-contacts-schema.mjs',
 'test-whatsapp-unknown-contacts-ui.mjs',
 'test-whatsapp-unknown-review.mjs',
 'test-whatsapp-experience.mjs',
];
for(const test of tests){
 console.log('\n--- '+test+' ---');
 const r=spawnSync(process.execPath,['--experimental-strip-types','scripts/'+test],{stdio:'inherit'});
 if(r.error||r.status!==0){console.error('FAIL: '+test);process.exit(1);}
}
console.log('\nPASS: '+tests.length+' explicitly allowlisted offline WhatsApp regression tests. No live test invoked.');

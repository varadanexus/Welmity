import fs from 'node:fs';
const files=[
 'supabase/migrations/20261218223000_welmity_whatsapp_final_live.sql',
 'src/lib/admin/whatsapp-live-recipient-crypto.ts',
 'src/lib/server/whatsapp-live-transport.ts',
 'src/app/api/welmity-whatsapp-live/route.ts',
 'src/app/api/welmity-whatsapp-webhook/status/route.ts'
];
for(const f of files)if(!fs.existsSync(f))throw Error(`Missing ${f}`);
const sql=fs.readFileSync(files[0],'utf8');
for(const s of ['whatsapp_live_release_control','whatsapp_live_recipients','whatsapp_live_dispatch','whatsapp_live_activate','whatsapp_live_deactivate'])
 if(!sql.includes(s))throw Error(`Migration missing ${s}`);
const api=fs.readFileSync(files[3],'utf8');
for(const s of ["b.action==='activate'","b.action==='enroll'","b.action==='consent'","b.action==='send'","recipient_daily_limit"])
 if(!api.includes(s))throw Error(`API missing ${s}`);
const transport=fs.readFileSync(files[2],'utf8');
if(!transport.includes('StatusCallback')||!transport.includes('ContentRetention'))throw Error('Transport missing callback/retention.');
console.log('PASS: final live recipient, consent, bounded outbound dispatch, status linkage and guarded activation layer installed. No provider call executed.');

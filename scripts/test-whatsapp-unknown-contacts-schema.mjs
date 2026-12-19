import fs from 'node:fs';
import path from 'node:path';
const dir=path.join('supabase','migrations');
const files=fs.readdirSync(dir).filter(f=>/^\d{14}_welmity_whatsapp_unknown_contacts\.sql$/.test(f));
if(files.length!==1) throw Error('Expected exactly one L6.8A migration.');
const sql=fs.readFileSync(path.join(dir,files[0]),'utf8').replace(/--[^\n]*/g,'');
const table='welmity_admin.whatsapp_live_unknown_contacts';
const events='welmity_admin.whatsapp_live_unknown_contact_events';
const checks=[
 ['unknown contacts table',sql.includes('create table if not exists '+table+' (')],
 ['encrypted phone column',/phone_ciphertext text not null/i.test(sql)],
 ['blind digest unique',/phone_digest text not null unique/i.test(sql)],
 ['suffix field restricted',/phone_suffix text not null check/i.test(sql)],
 ['no consent inheritance fields or writes',!/\bconsent\w*\b/i.test(sql)&&!/\b(?:insert\s+into|update|delete\s+from)\s+welmity_admin\.whatsapp_live_recipients\b/i.test(sql)],
 ['controlled states',/state in \('pending','converted','ignored'\)/i.test(sql)],
 ['recipient conversion link',/recipient_id uuid null references welmity_admin\.whatsapp_live_recipients/i.test(sql)],
 ['conversation preservation link',/conversation_id uuid null references welmity_admin\.whatsapp_live_conversations/i.test(sql)],
 ['audit event table',sql.includes('create table if not exists '+events+' (')],
 ['RLS enabled on both tables',[table,events].every(t=>sql.includes('alter table '+t+' enable row level security;'))],
 ['owner read policy for both tables',[table,events].every(t=>sql.includes('on '+t+'\n  for select to welmity_admin_runtime\n  using (welmity_admin.whatsapp_live_owner());')||sql.replace(/\r\n/g,'\n').includes('on '+t+'\n  for select to welmity_admin_runtime\n  using (welmity_admin.whatsapp_live_owner());'))],
 ['no direct runtime write policies',!/create policy[^;]+for\s+(update|insert|delete|all)\b/i.test(sql)],
 ['public and runtime privileges revoked on both tables',[table,events].every(t=>sql.includes('revoke all on '+t+' from public, anon, authenticated, welmity_admin_runtime;'))],
 ['runtime grants SELECT only',((sql.match(/\bgrant\b[^;]+;/gi)||[]).length===2)&&[table,events].every(t=>sql.includes('grant select on '+t+' to welmity_admin_runtime;'))],
 ['webhook write deferred',!/\b(?:create\s+(?:or\s+replace\s+)?function|insert\s+into)\b/i.test(sql)]
];
let pass=0; for(const [name,ok] of checks){console.log((ok?'PASS':'FAIL')+': '+name);if(ok)pass++;}
console.log('RESULT: '+pass+'/'+checks.length+' PASS');
console.log('Static checks only. No database or provider requests.');
if(pass!==checks.length)process.exitCode=1;

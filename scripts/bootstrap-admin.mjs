// Run locally only after approved migration. Never deploy owner credentials.
import {Pool} from 'pg';
import {randomBytes,scrypt} from 'node:crypto';
import {readFileSync,appendFileSync,existsSync} from 'node:fs';
const raw=process.env.WELMITY_BOOTSTRAP_OWNER_URL;const pw=process.env.WELMITY_BOOTSTRAP_PASSWORD;const em=(process.env.WELMITY_BOOTSTRAP_EMAIL||'').trim().toLowerCase();const name=(process.env.WELMITY_BOOTSTRAP_NAME||'').trim();
import {meetsPasswordPolicy,passwordHelp} from '../src/lib/admin/password-policy.mjs';
if(!raw||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)||em.length>254||!name||name.length>100)throw Error('Supply valid owner configuration, email and display name.');
if(!meetsPasswordPolicy(pw))throw Error(passwordHelp);
const file='.env.local';const current=existsSync(file)?readFileSync(file,'utf8'):'';if(/^\s*(?:WELMITY_ADMIN_DATABASE_URL|WELMITY_ADMIN_ORIGIN)\s*=/m.test(current))throw Error('Admin configuration already exists. Do not overwrite it.');
const u=new URL(raw);if(!u.hostname.endsWith('.pooler.supabase.com')||decodeURIComponent(u.username)!=='postgres.gokdkwtgudroxvkmibmn'||!['5432','6543'].includes(u.port))throw Error('Use the dedicated Welmity project shared pooler owner URL.');
for(const k of [...u.searchParams.keys()])u.searchParams.delete(k);
const ca=process.env.WELMITY_ADMIN_DB_CA_B64;const ssl={rejectUnauthorized:true,...(ca?{ca:Buffer.from(ca,'base64').toString('utf8')}:{})};
const pool=new Pool({connectionString:u.toString(),ssl,max:1,connectionTimeoutMillis:8000});
const salt=randomBytes(16);const key=await new Promise((resolve,reject)=>scrypt(pw,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024},(e,k)=>e?reject(e):resolve(k)));const hash=`scrypt-v1$${salt.toString('hex')}$${key.toString('hex')}`;const runtimePassword=randomBytes(40).toString('base64url');
let c;let committed=false;
try{c=await pool.connect();await c.query('begin');await c.query('select pg_advisory_xact_lock(784392613)');const {rows}=await c.query('select id from welmity_admin.roles where is_owner');if(rows.length!==1)throw Error('Owner role missing.');if((await c.query('select 1 from welmity_admin.users limit 1')).rowCount)throw Error('Bootstrap already completed; use existing owner.');
// Random base64url generated here only, cannot contain SQL quote.
await c.query(`alter role welmity_admin_runtime login password '${runtimePassword}'`);const owner=(await c.query('insert into welmity_admin.users(email,display_name,password_hash,role_id,must_change_password) values($1,$2,$3,$4,true) returning id',[em,name,hash,rows[0].id])).rows[0].id;
await c.query("insert into welmity_admin.audit(actor_id,action,module,target) values($1,'bootstrap','users',$1::uuid::text)",[owner]);await c.query('commit');committed=true;
const runtime=new URL(u);runtime.username='welmity_admin_runtime.gokdkwtgudroxvkmibmn';runtime.password=runtimePassword;runtime.port='6543';
appendFileSync(file,`\n# Server-only admin configuration. NEVER commit.\nWELMITY_ADMIN_DATABASE_URL=${runtime.toString()}\nWELMITY_ADMIN_ORIGIN=http://localhost:3000\n${ca?'WELMITY_ADMIN_DB_CA_B64='+ca+'\n':''}`,{mode:0o600});console.log('Owner created. Server-only runtime URL saved to .env.local. Do not share it.');
}catch(e){if(c&&!committed)await c.query('rollback').catch(()=>{});console.error(committed?'Database initialized, but writing .env.local failed. Rotate runtime credential using database owner, then set environment manually.':'Bootstrap failed. No committed changes. Verify migration, TLS and database role permissions.');process.exitCode=1;}finally{c?.release();await pool.end();}


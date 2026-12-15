import {Pool} from 'pg';
let stage='validate connection URI', pool;
try {
 const u=new URL(process.env.WELMITY_DIAGNOSTIC_URL||'');
 if(u.protocol!=='postgresql:'||!u.hostname.endsWith('.pooler.supabase.com')||decodeURIComponent(u.username)!=='postgres.gokdkwtgudroxvkmibmn'||u.port!=='5432'||u.pathname!=='/postgres'||!u.password)throw Object.assign(new Error(),{code:'INVALID_SESSION_URI'});
 for(const k of [...u.searchParams.keys()])u.searchParams.delete(k);
 const ca=process.env.WELMITY_ADMIN_DB_CA_B64;
 stage='connect with verified TLS';
 pool=new Pool({connectionString:u.toString(),ssl:{rejectUnauthorized:true,...(ca?{ca:Buffer.from(ca,'base64').toString('utf8')}:{})},max:1,connectionTimeoutMillis:8000});
 const client=await pool.connect();
 try {
 console.log('PASS: Database connection with verified TLS.');
 stage='verify schema and owner role';
 const {rows:[r]}=await client.query("select current_user='postgres' as owner_connection, (select count(*)::int from welmity_admin.roles where is_owner) as owner_roles,(select count(*)::int from welmity_admin.users) as users,(select rolcanlogin from pg_roles where rolname='welmity_admin_runtime') as runtime_login");
 console.log(JSON.stringify(r));
 stage='check bootstrap audit SQL';
 await client.query("prepare welmity_diagnostic_audit as insert into welmity_admin.audit(actor_id,action,module,target) values($1,'bootstrap','users',$1::uuid::text)");
 await client.query('deallocate welmity_diagnostic_audit');
 console.log('PASS: Bootstrap audit statement parses. No database writes performed.');
 }finally{client.release();}
}catch(e){const code=typeof e?.code==='string'&&/^[A-Z0-9_]{1,80}$/.test(e.code)?e.code:'UNKNOWN';console.error('FAIL: '+stage+'; code='+code);process.exitCode=1;}
finally{if(pool)await pool.end();}


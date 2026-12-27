import {Pool, type PoolClient} from 'pg';
// Shared with the standalone Netlify scheduler; do not import Next's server-only entry here.
export function assertBaselineProfile(){
 if(['WELMITY_ADMIN_RUNTIME_PROFILE','WELMITY_ADMIN_AUTH_DATABASE_URL','WELMITY_ADMIN_REQUEST_DATABASE_URL','WELMITY_CAMPAIGN_WORKER_DATABASE_URL'].some(key=>process.env[key]!==undefined))throw Error('Isolated database profiles are not supported by the initial release');
}
let pool:Pool|undefined;
export function adminOrigin(){const value=process.env.WELMITY_ADMIN_ORIGIN; if(!value)throw Error('Admin not configured');const u=new URL(value);if(u.origin!==value || (u.protocol!=='https:'&&!(u.protocol==='http:'&&u.hostname==='localhost')))throw Error('Invalid admin origin');return u;}
export function adminPool(){
 assertBaselineProfile();
 if(!pool){const raw=process.env.WELMITY_ADMIN_DATABASE_URL;if(!raw)throw Error('Admin not configured');const u=new URL(raw);if(!u.username.startsWith('welmity_admin_runtime.')&&u.username!=='welmity_admin_runtime')throw Error('Use restricted database role');if(!u.hostname.endsWith('.pooler.supabase.com')||u.port!=='6543'||!decodeURIComponent(u.username).endsWith('.gokdkwtgudroxvkmibmn'))throw Error('Invalid Welmity pooler');for(const k of [...u.searchParams.keys()])u.searchParams.delete(k);const ca=process.env.WELMITY_ADMIN_DB_CA_B64;pool=new Pool({connectionString:u.toString(),ssl:{rejectUnauthorized:true,...(ca?{ca:Buffer.from(ca,'base64').toString('utf8')}:{})},max:2,idleTimeoutMillis:10000,connectionTimeoutMillis:5000});pool.on('error',()=>console.error('Welmity admin database connection error'));}return pool;}
type Work<T>=(c:PoolClient)=>Promise<T>;
async function run<T>(pool:Pool,fn:Work<T>){const c=await pool.connect();try{
 // The baseline app must never interpret a partially installed policy schema as
 // unrestricted. Check before BEGIN so repeatable-read callers retain their contract.
 const baseline=await c.query(`select not exists(select from pg_catalog.pg_roles where rolname in ('welmity_admin_request','welmity_admin_auth'))
  and exists (
    select 1 from pg_catalog.pg_roles r
    where r.rolname='welmity_org_ops'
      and not r.rolcanlogin
      and not r.rolsuper
      and not r.rolbypassrls
      and not r.rolcreaterole
      and not r.rolcreatedb
      and not r.rolreplication
      and not r.rolinherit
      and not pg_catalog.pg_has_role(current_user,r.oid,'MEMBER')
      and not exists (
        select 1 from unnest(array[
          'welmity_admin.ops_apply(uuid,jsonb,text,uuid)',
          'welmity_admin.ops_snapshot(text,date)',
          'welmity_admin.ops_labels(text,text,uuid)',
          'welmity_admin.ops_list(text,uuid)',
          'welmity_admin.ops_people(text)'
        ]) as sig
        where not exists (
          select 1 from pg_catalog.pg_proc p
          where p.oid=pg_catalog.to_regprocedure(sig)
            and p.proowner=r.oid
            and p.prosecdef
            and pg_catalog.has_function_privilege(current_user,p.oid,'EXECUTE')
        )
      )
  )
  and not exists(select from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='welmity_admin' and c.relname in ('wa_campaign_authority','staff_access_layers','register_policy','employee_projection_policy','authorization_release','governance_session_policy','staff_admin_limits')) as supported`);
 if(baseline.rows[0]?.supported!==true)throw Error('Unexpected authorization schema for initial release');
 await c.query('begin');
 // SET LOCAL (not a SELECT) leaves callers free to set transaction isolation.
 await c.query("set local statement_timeout = '8000ms'");
 const r=await fn(c);await c.query('commit');return r;
 }catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
export async function transaction<T>(fn:Work<T>){return run(adminPool(),fn);}
export const authTransaction=transaction;

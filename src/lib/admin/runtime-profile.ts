import 'server-only';
import {Pool} from 'pg';
import {assertBaselineProfile} from './db';
type Service='auth'|'request'|'operations'|'worker';
const names={auth:['WELMITY_ADMIN_AUTH_DATABASE_URL','welmity_admin_auth'],request:['WELMITY_ADMIN_REQUEST_DATABASE_URL','welmity_admin_request'],operations:['WELMITY_ADMIN_DATABASE_URL','welmity_admin_runtime'],worker:['WELMITY_CAMPAIGN_WORKER_DATABASE_URL','welmity_campaign_worker']} as const;
export function runtimeProfile():Service|'transition'{
 assertBaselineProfile();
 return 'transition';
}
const pools=new Map<Service,Pool>();
export function servicePool(service:Service){
 if(runtimeProfile()!==service)throw Error('Database service not available in this process');
 const cached=pools.get(service);if(cached)return cached;
 const [variable,role]=names[service],u=new URL(process.env[variable]??'');
 if(!['postgresql:','postgres:'].includes(u.protocol)||!u.password||u.username!==role+'.gokdkwtgudroxvkmibmn'||u.hostname!=='aws-0-eu-west-2.pooler.supabase.com'||u.port!=='6543'||u.pathname!=='/postgres'||u.search||u.hash)throw Error('Invalid database service endpoint');
 const ca=process.env.WELMITY_ADMIN_DB_CA_B64;
 const pool=new Pool({connectionString:u.href,ssl:{rejectUnauthorized:true,...(ca?{ca:Buffer.from(ca,'base64').toString('utf8')}:{})},max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:10000});pool.on('error',()=>console.error('Database service unavailable'));pools.set(service,pool);return pool;
}
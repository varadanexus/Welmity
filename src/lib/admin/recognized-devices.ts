import type {PoolClient} from 'pg';
import {deviceDigest,devicesEnabled} from './device-policy';
import {deviceDescription} from './session-policy';
import {token} from './security';
const S='welmity_admin.';
export async function auditDevice(c:PoolClient,user:string,action:string){await c.query(`insert into ${S}audit(actor_id,action,module,target) values($1,$2,'users','')`,[user,action]);}
// Called only after MFA succeeds and the session and metadata have been inserted.
export async function recognizeMfaLogin(c:PoolClient,user:string,factor:string,hash:string,raw:unknown){
 if(!devicesEnabled(process.env))return;
 const digest=deviceDigest(user,raw);
 const found=digest?(await c.query<{id:string}>(`update ${S}admin_recognized_devices set last_login_at=clock_timestamp() where user_id=$1 and factor_id=$2 and token_digest=$3 and expires_at>clock_timestamp() returning id`,[user,factor,digest])).rows[0]:null;
 if(found)await c.query(`update ${S}admin_session_metadata set recognized_device_id=$2 where token_hash=$1`,[hash,found.id]);
 await auditDevice(c,user,found?'device_recognized_login':'device_unrecognized_login');
}
export async function listDevices(c:PoolClient,user:string,factor:string,hash:string,raw:unknown){
 return (await c.query(`select d.id,d.name,d.browser,d.os,d.device,d.created_at,d.expires_at,d.last_login_at,(d.token_digest=coalesce($4,'')) as current_browser,exists(select 1 from ${S}admin_session_metadata m where m.token_hash=$3 and m.recognized_device_id=d.id) as current_session, (select count(*)::int from ${S}admin_session_metadata m join ${S}sessions s on s.token_hash=m.token_hash where m.recognized_device_id=d.id and s.user_id=$1 and s.expires_at>clock_timestamp()) as active_sessions from ${S}admin_recognized_devices d where d.user_id=$1 and d.factor_id=$2 and d.expires_at>clock_timestamp() order by d.created_at desc`,[user,factor,hash,deviceDigest(user,raw)])).rows;
}
export async function registerDevice(c:PoolClient,user:string,factor:string,hash:string,name:string,ua:string,raw:unknown){
 const rows=await listDevices(c,user,factor,hash,raw);if(rows.some(d=>d.current_browser||d.current_session))return {status:'exists'} as const;if(rows.length>=10)return {status:'limit'} as const;
 if(!(await c.query(`select 1 from ${S}admin_session_metadata where token_hash=$1`,[hash])).rowCount)return {status:'metadata'} as const;
 await c.query(`delete from ${S}admin_recognized_devices where user_id=$1 and (expires_at<=clock_timestamp() or factor_id<>$2)`,[user,factor]);
 const rawToken=token(),d=deviceDescription(ua),id=(await c.query<{id:string}>(`insert into ${S}admin_recognized_devices(user_id,factor_id,token_digest,name,browser,os,device) values($1,$2,$3,$4,$5,$6,$7) returning id`,[user,factor,deviceDigest(user,rawToken),name,d.browser,d.os,d.device])).rows[0].id;
 await c.query(`update ${S}admin_session_metadata set recognized_device_id=$2 where token_hash=$1`,[hash,id]);await auditDevice(c,user,'device_registered');return {status:'ok',rawToken} as const;
}
export async function renameDevice(c:PoolClient,user:string,factor:string,id:string,name:string){const n=(await c.query(`update ${S}admin_recognized_devices set name=$4 where user_id=$1 and factor_id=$2 and id=$3 and expires_at>clock_timestamp()`,[user,factor,id,name])).rowCount;if(n)await auditDevice(c,user,'device_renamed');return !!n;}
export async function removeDevice(c:PoolClient,user:string,factor:string,hash:string,id:string,raw:unknown){
 const d=(await c.query<{current_browser:boolean}>(`select token_digest=coalesce($4,'') as current_browser from ${S}admin_recognized_devices where user_id=$1 and factor_id=$2 and id=$3`,[user,factor,id,deviceDigest(user,raw)])).rows[0];if(!d)return null;
 const removed=await c.query<{current:boolean}>(`delete from ${S}sessions s using ${S}admin_session_metadata m where s.user_id=$1 and s.token_hash=m.token_hash and m.recognized_device_id=$2 returning s.token_hash=$3 as current`,[user,id,hash]);
 await c.query(`delete from ${S}admin_recognized_devices where user_id=$1 and factor_id=$2 and id=$3`,[user,factor,id]);await auditDevice(c,user,'device_removed');return {count:removed.rowCount??0,signedOut:removed.rows.some(x=>x.current),clearDevice:d.current_browser};
}

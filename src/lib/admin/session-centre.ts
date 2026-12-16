import type {PoolClient} from 'pg';
import {deviceDescription,sessionCentreEnabled,sessionHandle} from './session-policy';
const S='welmity_admin.';
type Primary='password'|'email'|'whatsapp';
type Factor='totp'|'recovery'|'email'|'whatsapp';
// Metadata is advisory only; it never participates in authentication or authorizes a trusted-device bypass.
export async function recordMfaSession(c:PoolClient,hash:string,primary:Primary,second:Factor,ua:string){
 if(!sessionCentreEnabled(process.env))return;
 const d=deviceDescription(ua);
 await c.query(`insert into ${S}admin_session_metadata(token_hash,browser,os,device,primary_method,second_factor) values($1,$2,$3,$4,$5,$6)`,[hash,d.browser,d.os,d.device,primary,second]);
}
export async function touchSession(c:PoolClient,hash:string){if(!sessionCentreEnabled(process.env))return;await c.query(`update ${S}admin_session_metadata set last_seen_at=clock_timestamp() where token_hash=$1 and last_seen_at<clock_timestamp()-interval '60 seconds'`,[hash]);}
type Row={token_hash:string;created_at:Date;expires_at:Date;browser:string|null;os:string|null;device:string|null;primary_method:string|null;second_factor:string|null;last_seen_at:Date|null};
async function rows(c:PoolClient,user:string,current:string){return (await c.query<Row>(`select s.token_hash,s.created_at,s.expires_at,m.browser,m.os,m.device,m.primary_method,m.second_factor,m.last_seen_at from ${S}sessions s left join ${S}admin_session_metadata m on m.token_hash=s.token_hash where s.user_id=$1 and s.expires_at>clock_timestamp() order by (s.token_hash=$2) desc,s.created_at desc limit 100`,[user,current])).rows;}
export async function listOwnSessions(c:PoolClient,user:string,current:string){await touchSession(c,current);return (await rows(c,user,current)).map(({token_hash,...r})=>({...r,id:sessionHandle(token_hash),current:token_hash===current}));}
export async function revokeOwnSessions(c:PoolClient,user:string,current:string,action:'revoke'|'revoke-others',id?:string){
 let count=0;
 if(action==='revoke-others')count=(await c.query(`delete from ${S}sessions where user_id=$1 and token_hash<>$2 and expires_at>clock_timestamp()`,[user,current])).rowCount??0;
 else{const target=(await rows(c,user,current)).find(x=>x.token_hash!==current&&sessionHandle(x.token_hash)===id);if(!target)return null;count=(await c.query(`delete from ${S}sessions where user_id=$1 and token_hash=$2 and token_hash<>$3 and expires_at>clock_timestamp()`,[user,target.token_hash,current])).rowCount??0;if(!count)return null;}
 await c.query(`insert into ${S}audit(actor_id,action,module,target) values($1,$2,'users','')`,[user,action==='revoke'?'session_revoked_other':'session_revoked_others']);return count;
}

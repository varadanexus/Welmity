import {createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import {operationContracts} from './operation-contract';
import {authorizationCatalog} from './access-registry';
import {evaluatePermission,type Actor} from './authorization-engine';

export const layerDev=()=>process.env.NODE_ENV==='development'&&process.env.WELMITY_ADMIN_ORIGIN==='http://localhost:3000';
const contractKeys=[...new Set<string>(operationContracts.map(c=>c.permission))];
export const layerKeys=[...contractKeys,'media.read','seo.read'];
type Entry={id:string;kind:'role'|'grant'|'deny';key:string;label:string;approved:string[];eligible:boolean;starts:string;ends:string|null;revoked:string|null};
type Snapshot={primary:string;name:string;permissions:string[];active:boolean;protected:boolean;layers:Entry[];roles:{id:string;name:string;permissions:string[]}[];legacyTerms?:Actor['terms']};
export async function layerReady(c:PoolClient){return layerDev()&&(await c.query("select to_regprocedure('welmity_admin.layer_snapshot(uuid)') is not null ok")).rows[0].ok===true;}
async function context(c:PoolClient,token:string){await c.query("select set_config('welmity.layers_session',$1,true)",[token]);}
async function snapshot(c:PoolClient,id:string):Promise<Snapshot>{return (await c.query('select welmity_admin.layer_snapshot($1) value',[id])).rows[0].value;}
const stamp=(s:Snapshot)=>createHash('sha256').update(JSON.stringify(s)).digest('hex');
function resolve(s:Snapshot,id:string,now:number){
 const live=s.layers.filter(l=>!l.revoked&&l.eligible);const actor:Actor={id,active:s.active,is_owner:false,must_change_password:false,permissions:s.permissions,org:null,teams:[],branches:[],departments:[],sessionEnd:Number.MAX_SAFE_INTEGER,
 additional:live.filter(l=>l.kind==='role').map(l=>({id:l.key,permissions:l.approved,start:Date.parse(l.starts),end:l.ends?Date.parse(l.ends):null})),
 terms:[...(s.legacyTerms??[]),...live.flatMap(l=>l.kind==='role'?[]:[{permission:l.key,effect:l.kind,start:Date.parse(l.starts),end:l.ends?Date.parse(l.ends):null}])]};
 return layerKeys.map(permission=>{const d=evaluatePermission(actor,permission,authorizationCatalog,now);return {permission,allowed:d.allowed,source:d.source,reason:d.reason,roles:live.filter(l=>l.kind==='role'&&l.approved.includes(permission)&&Date.parse(l.starts)<=now&&(!l.ends||Date.parse(l.ends)>now)).map(l=>l.label),until:d.expiresAt===Number.MAX_SAFE_INTEGER?null:d.expiresAt};});
}
export async function layerPermissions(c:PoolClient,id:string,token:string,legacy:string[]){
 if(!await layerReady(c))return legacy;await context(c,token);const s=await snapshot(c,id);if(!s.layers.length)return legacy;
 const covered=s.legacyTerms?layerKeys:contractKeys;
 return [...legacy.filter(p=>!covered.includes(p)),...resolve(s,id,Date.now()).filter(d=>d.allowed&&covered.includes(d.permission)).map(d=>d.permission)];
}
type Fail=(status:number,message:string)=>never;
export async function manageLayers(c:PoolClient,target:string,token:string,b:Record<string,unknown>,fail:Fail){
 if(!await layerReady(c))fail(409,'Additional access requires the L13D.3 development schema.');await context(c,token);const s=await snapshot(c,target);
 if(s.protected)fail(403,'Protected account.');
 const extended=(await c.query("select to_regprocedure('welmity_admin.available_layer_keys()') is not null ready")).rows[0].ready===true;
 const installed:string[]=extended?(await c.query('select welmity_admin.available_layer_keys() keys')).rows[0].keys:contractKeys.filter(k=>!k.startsWith('workspace_summary.'));
 const keys=layerKeys.filter(k=>installed.includes(k));
 if(b.op==='inspect')return {primary:s.name,roles:s.roles.filter(r=>r.permissions.every(k=>keys.includes(k))),keys,layers:s.layers,preview:resolve(s,target,Date.now()).filter(d=>keys.includes(d.permission)),version:stamp(s)};
 if(b.op!=='save'||b.confirm!==true||b.version!==stamp(s))fail(409,'Access changed. Reopen the employee access profile.');
 if(typeof b.reason!=='string'||!b.reason.trim()||b.reason.trim().length>240||typeof b.key!=='string'||!['role','grant','deny','revoke'].includes(String(b.kind)))fail(400,'Select a change and give a reason.');
 if(b.kind==='role'?!s.roles.some(r=>r.id===b.key&&r.permissions.every(k=>keys.includes(k))):b.kind==='revoke'?!s.layers.some(l=>!l.revoked&&l.id===b.key):!keys.includes(b.key))fail(400,'Invalid selection.');
 const parse=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():fail(400,'Invalid date.');
 try{await c.query('select welmity_admin.layer_change($1,$2,$3,$4,$5,$6,$7::jsonb)',[target,b.kind,b.key,b.kind==='revoke'?null:parse(b.start),b.kind==='revoke'||b.end===null?null:parse(b.end),b.reason.trim(),JSON.stringify(s)]);}catch(e){const code=(e as {code?:string}).code;if(['42501','P0002'].includes(code??''))fail(403,'Recent owner sign-in required or target no longer available.');if(['40001','23505'].includes(code??''))fail(409,'Access changed or the interval overlaps. Reload the profile.');throw e;}
 return {ok:true};
}
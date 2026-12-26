import type {PoolClient} from 'pg';
import {randomUUID} from 'node:crypto';
import {orgInstalled,orgOperations} from './org-operations-db';
import type {OrgActor} from './org-grants';
import {register} from './organization';
type Fail=(status:number,message:string)=>never;
export async function organization(c:PoolClient,sessionHash:string,actor:OrgActor,b:Record<string,unknown>,fail:Fail){
 const uuid=(v:unknown)=>typeof v==='string'&&/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(v);
 await c.query("select set_config('welmity.org_session',$1,true)",[sessionHash]);
 try{
 if(b.op==='save'&&!(await c.query("select to_regprocedure('welmity_admin.org_assignment_ready()') is not null ready")).rows[0]?.ready)fail(503,'Organization assignment safeguards unavailable.');
 if(b.op==='save'&&(await c.query('select welmity_admin.org_assignment_ready() ready')).rows[0]?.ready!==true)fail(503,'Organization assignment safeguards incomplete.');
 if((!actor.is_owner||b.op!=='save')&&await orgInstalled(c))return await orgOperations(c,actor,b,fail);
 if(!actor.is_owner)return fail(403,'Delegated organization access is not installed.');
 if(b.op==='ready')return {installed:false};
 const org=(await c.query('select welmity_admin.org_discover() as id')).rows[0].id as string|null;
 if(b.op==='save'){
  if(!Array.isArray(b.changes)||!b.changes.length||b.changes.length>100||!uuid(b.org)||org&&b.org!==org)fail(400,'Invalid change set or organization.');
  await c.query('select welmity_admin.org_apply($1,$2::jsonb,$3,$4)',[b.org,JSON.stringify(b.changes),b.reason,randomUUID()]);return {saved:true};
 }
 if(!['overview','chart','people','list'].includes(String(b.op)))return fail(400,'Unknown organization operation.');
 if(!org)return {org:null};
 if(b.op==='overview')return {org,...(await c.query('select welmity_admin.org_overview($1) as data',[org])).rows[0].data};
 if(b.op==='people'){
  const q=typeof b.search==='string'?b.search.trim():'';
  if(q.length<2||q.length>160)return {org,rows:[]};
  // Keep the routine's session/capability checks. An empty term returns no identities.
  // The enclosing API separately requires a current non-QA owner. No widened grants.
  const {rows}=await c.query('select id,label from welmity_admin.org_people($1)',[q]);
  return {org,rows};
 }
 if(b.op==='chart'){
  if(typeof b.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(b.day))fail(400,'Select a chart date.');
  return {org,rows:(await c.query('select v from welmity_admin.org_chart($1,$2) v',[org,b.day])).rows.map(r=>r.v)};
 }
 if(b.op!=='list'||!register(b.register)||b.after!=null&&!uuid(b.after))return fail(400,'Invalid register or cursor.');
 const rows=(await c.query('select v from welmity_admin.org_page($1,$2,$3,51) v',[org,'org_'+b.register,b.after??null])).rows.map(r=>r.v);
 return {org,rows:rows.slice(0,50),next:rows.length>50?rows[49].id:null};
 }catch(e){const code=(e as {code?:string}).code;
 if(code==='42501')return fail(403,'Organization access denied.');
 if(code==='P0001'||code?.startsWith('23')||code?.startsWith('22'))return fail(409,'Change not accepted. Check required fields, effective dates, references and revision. Refresh before editing.');
 throw e;}
}
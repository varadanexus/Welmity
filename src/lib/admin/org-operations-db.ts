import type {PoolClient} from 'pg';
import {register} from './organization';
import {orgAllows,type OrgActor} from './org-grants';
import {randomUUID} from 'node:crypto';
import {employeeProjection,scopedMutationReady} from './employee-projection';
export async function orgInstalled(c:PoolClient){
 const signatures=['ops_snapshot(text,date)','ops_list(text,uuid)','ops_labels(text,text,uuid)','ops_people(text)','ops_apply(uuid,jsonb,text,uuid)'];
 return (await c.query(`select not exists(select from unnest($1::text[]) f where
  has_function_privilege(to_regprocedure('welmity_admin.'||f),'EXECUTE') is not true) ready`,[signatures])).rows[0]?.ready===true;
}
export async function orgOperations(c:PoolClient,a:OrgActor,b:Record<string,unknown>,fail:(s:number,m:string)=>never){
 const v=b.register,after=b.after??null;
 const denied=()=>fail(403,'Organization access denied.');
 const check=(v:string,op='read')=>{if(!orgAllows(a,v,op))denied()};
 try{
 const projection=a.is_owner?null:await employeeProjection(c,b.op==='save');
 if(projection?.restricted&&!(await scopedMutationReady(c))){
  if(b.op==='labels'&&v==='memberships'&&register(b.source)){
   check(v);check(b.source);const {rows}=await c.query('select v from welmity_admin.employee_membership_labels($1,$2) v',['org_'+b.source,after]);return {rows:rows.slice(0,50).map(r=>r.v),next:rows.length>50?rows[49].v.id:null};
  }
  if(b.op!=='people'||(projection.name??0)<2)return denied();
  check('memberships','create');check('memberships','read');
  const {rows}=await c.query('select * from welmity_admin.employee_people($1)',[b.search]);return {rows};
 }
 if(b.op==='list'&&register(v)){check(v);const data=(await c.query('select welmity_admin.ops_list($1,$2) data',['org_'+v,after])).rows[0].data;return projection?.restricted?{...data,projectionRevision:projection.revision}:data;}
 if(b.op==='labels'&&register(v)&&register(b.source)){check(v);check(b.source);const {rows}=await c.query('select v from welmity_admin.ops_labels($1,$2,$3) v',['org_'+b.source,'org_'+v,after]);return {rows:rows.slice(0,50).map(r=>r.v),next:rows.length>50?rows[49].v.id:null};}
 if(b.op==='overview'||b.op==='chart'){check(b.op);return (await c.query('select welmity_admin.ops_snapshot($1,$2) data',['org_'+b.op,b.day||null])).rows[0].data;}
 if(b.op==='people'){check('memberships','create');const {rows}=await c.query('select * from welmity_admin.ops_people($1)',[b.search]);return {rows};}
  if(b.op==='save'&&Array.isArray(b.changes)&&b.changes.length&&b.changes.length<=100){for(const x of b.changes){if(!x||typeof x.entity!=='string'||!x.entity.startsWith('org_')||!x.fields||typeof x.fields!=='object')return denied();const t=x.entity.slice(4);if(x.expected_revision===0)check(t,'create');else{if(Object.hasOwn(x.fields,'period'))check(t,'close');if(Object.keys(x.fields).some(k=>k!=='period'))check(t,'revise');}}await c.query('select welmity_admin.ops_apply($1,$2::jsonb,$3,$4)',[b.org,JSON.stringify(b.changes),b.reason,randomUUID()]);return {saved:true};}
 return fail(400,'Unknown organization operation.');
 }catch(e){const code=(e as {code?:string}).code;if(code==='42501')return denied();if(code==='P0001'||code?.startsWith('22')||code?.startsWith('23'))return fail(409,'Change or request not accepted. Check the record, revision, dates and relationships.');throw e;}
}

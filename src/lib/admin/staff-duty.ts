import type {PoolClient} from 'pg';
import {effectiveSessionDecision,type Identity} from './authorization-engine';
import {authorizationCatalog} from './access-registry';
import {layerDev} from './staff-layers';
import {operationContracts} from './operation-contract';
import {allowedPage} from './page-policy';
import {employeeProjection} from './employee-projection';
const scalarDutyKeys=new Set<string>(operationContracts.map(c=>c.permission));
type Fail=(status:number,message:string)=>never;
export async function checkRegisterDelegation(c:PoolClient,target:unknown,roles:unknown[],fail:Fail){
 const {rows:[schema]}=await c.query("select to_regclass('welmity_admin.register_policy') is not null installed");
 if(schema.installed&&!(await c.query('select welmity_admin.register_delegation_clear($1,$2::uuid[]) ok',[target,roles])).rows[0].ok)fail(403,'Record or field policy requires owner review.');
}
export async function staffDuty(c:PoolClient,a:Identity,token:string,b:Record<string,unknown>,fail:Fail){
 if(!layerDev()||a.qa_account||a.must_change_password)fail(403,'Development staff administration unavailable.');
 if(!(await c.query("select to_regprocedure('welmity_admin.staff_duty_choices()') is not null ready")).rows[0].ready)fail(409,'L13D.4 schema required.');
 await c.query("select set_config('welmity.layers_session',$1,true)",[token]);
 if(b.op==='editor'){
  if(!a.is_owner)fail(403,'Owner required.');
  if(!(await c.query("select to_regprocedure('welmity_admin.staff_ceiling_editor()') is not null ready")).rows[0].ready)fail(409,'Ceiling editor schema required.');
  const extended=(await c.query("select to_regprocedure('welmity_admin.staff_ceiling_review_rows()') is not null ready")).rows[0].ready;
  return {pairs:(await c.query(extended?'select x from welmity_admin.staff_ceiling_review_rows() x':'select x from welmity_admin.staff_ceiling_editor() x')).rows.map(r=>r.x).filter(p=>p.prior||p.required.every((k:string)=>scalarDutyKeys.has(k))).map(p=>({...p,eligibleRights:p.eligibleRights.filter((k:string)=>scalarDutyKeys.has(k))}))};
 }
 if(b.op==='ceiling'){
  if(!a.is_owner||b.confirm!==true||!Array.isArray(b.operations)||!Array.isArray(b.rights))fail(403,'Owner confirmation required.');
  if(b.rights.some(k=>!scalarDutyKeys.has(k)))fail(400,'Permission is outside the staff-duty vocabulary.');
  await c.query('select welmity_admin.staff_duty_config($1,$2,$3,$4,$5,$6,$7,$8)',[b.manager,b.role,b.employee,b.operations,b.rights,b.minutes,b.prior,b.reason]);return {ok:true};
 }
 if(a.is_owner)fail(403,'Use owner administration.');
 const projection=await employeeProjection(c,b.op==='apply');

 const permitted=(op:string)=>{const k='staff_duty.'+op;return authorizationCatalog.registered(k)&&[k,...authorizationCatalog.requires(k)].every(p=>effectiveSessionDecision(a,p).allowed)};
 const roleOps=['impact','create_role','duplicate','archive','restore','edit_role'];
 const choices=(await c.query('select x from welmity_admin.staff_duty_choices() x')).rows.map(r=>r.x).filter(x=>permitted(x.operation)&&allowedPage(a,roleOps.includes(x.operation)?'administration/roles':'administration/users'));
 if(b.op==='choices')return {choices,projectionRevision:projection?.revision??null};
 if(b.op!=='apply'||b.confirm!==true||typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>240)fail(400,'Review and justify the change.');
 const x=choices.find(x=>x.employee===b.employee&&x.operation===b.operation);if(!x)fail(403,'No eligible target and operation.');
 if(projection&&b.projectionRevision!==projection.revision)fail(409,'Staff authority changed. Refresh eligible actions.');
 await checkRegisterDelegation(c,x.employee,[x.role,...(x.managed??[]).map((r:{id:string})=>r.id),...(x.secondary??[]).map((r:{id:string})=>r.id)],fail);
 if(x.operation==='revoke'){
  try{const {rows}=await c.query('select welmity_admin.staff_duty_revoke($1,$2,$3::jsonb,$4) id',[b.employee,b.arg,JSON.stringify(b.expected),b.reason.trim()]);return {id:rows[0].id};}catch(e){const code=(e as {code?:string}).code;if(code==='40001'||code==='P0002')fail(409,'Access changed. Refresh and review again.');if(code==='42501')fail(403,'Restored access would exceed the nomination.');throw e;}
 }
 try{const r=await c.query('select welmity_admin.staff_duty_apply($1,$2,$3,$4,$5,$6) id',[b.employee,b.operation,b.arg,b.expiry,JSON.stringify(b.expected),b.reason.trim()]);return {id:r.rows[0].id};}catch(e){const k=(e as {code?:string}).code;if(k==='40001'||k==='23505')fail(409,'Preview changed or assignment overlaps. Reload before saving.');if(k==='P0002'||k==='42501')fail(403,'Access, scope or recent sign-in requirement not satisfied.');throw e;}
}
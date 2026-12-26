import type {PoolClient} from 'pg';
import {transaction} from '../admin/db';
import {content,editable,fixedUtility,isForm,issues,type Draft,type Diagnostic} from '../admin/whatsapp-template-builder';
import {catalogueIdentity} from './whatsapp-content-api';
import {inspectSubmission,providerWrite,verifyBinding,templateControl,staffTemplateInfrastructure} from './whatsapp-template-submission';

type Auth=(c:PoolClient)=>Promise<string>;
export class DraftError extends Error{}
function stop(reason:string):never{throw new DraftError(reason)}
const columns='id,revision,form,state,content_sid as sid,created_at as created,updated_at as updated,outcome';
const table='welmity_admin.whatsapp_template_drafts';
const evidence=`(select jsonb_agg(to_jsonb(h) order by h.revision desc) from
 (select revision,state,outcome,recorded_at as at,diagnostic from welmity_admin.whatsapp_template_submission_events
 where draft_id=d.id order by revision desc limit 30) h) as history,
 (d.state='created' and d.outcome='retryable' and d.updated_at>clock_timestamp()-interval '10 minutes') as "retryEligible",
 (d.updated_at<=clock_timestamp()-interval '90 seconds') as settled`;
export async function drafts(c:PoolClient){
 const {binding,otp}=catalogueIdentity();
 const rows=await c.query(`select d.*,v.snapshot->>'status' as provider,v.snapshot->>'reason' as reason,t.seen_at as observed
 from (select ${columns},${evidence} from ${table} d where binding=$1 and state<>'deleted') d
 left join welmity_admin.whatsapp_live_templates t on t.binding=$1 and t.content_sid=d.sid and t.content_sid<>$2
 left join welmity_admin.whatsapp_live_template_versions v on v.template_id=t.id and v.revision=t.revision and v.snapshot->>'isolated'='false'
 order by d.updated desc`,[binding,otp]);
 return {drafts:rows.rows};
}
export async function changeDraft(auth:Auth,b:Record<string,unknown>,staff=false){
 const {binding,otp}=catalogueIdentity(),action=b.action;
 const run=<T>(fn:(c:PoolClient,user:string)=>Promise<T>)=>transaction(async c=>{
  const user=await auth(c);if(catalogueIdentity().binding!==binding)stop('identity');return fn(c,user);
 });
 const save=action==='save';
 const scoped=async(c:PoolClient,op:string,params:object={})=>(await c.query('select welmity_admin.wa_staff_draft($1,$2) v',[op,JSON.stringify({binding,id:b.id,revision:b.revision,submit:!save,...params})])).rows[0].v;
 if(staff&&action!=='submit'&&!save)stop('invalid');
 if(save&&!(staff?fixedUtility(b.form):isForm(b.form)))stop('invalid');
 if(staff&&save)return run(c=>scoped(c,'save',{form:b.form}));
 if(save&&b.id===undefined)return run(async(c,user)=>(await c.query(`insert into ${table}(binding,owner_id,form) values($1,$2,$3) returning ${columns}`,[binding,user,b.form])).rows[0]);
 if(typeof b.id!=='string'||!/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(b.id)||!Number.isSafeInteger(b.revision))stop('invalid');
 const current=await run(async c=>{
  if(staff)return await scoped(c,'read') as Draft & {settled:boolean};
  const row=(await c.query(`select ${columns},${evidence} from ${table} d where id=$1 and revision=$2 and binding=$3 and state<>'deleted'`,[b.id,b.revision,binding])).rows[0] as Draft & {settled:boolean};
  if(!row)stop('conflict');return row;
 });
 // Every transition is fenced by the revision captured by the caller or preceding transaction.
 const move=(d:Draft,state:string,outcome:string,sid=d.sid,diagnostic?:Diagnostic)=>run(async c=>{
  if(diagnostic)await c.query(`select set_config('welmity.template_diagnostic',$1,true)`,[JSON.stringify(diagnostic)]);
  if(staff)return await scoped(c,'move',{revision:d.revision,state,outcome,sid}) as Draft;
  const r=await c.query(`update ${table} set state=$4,outcome=$5,content_sid=$6,form=coalesce($7::jsonb,form)
   where binding=$1 and id=$2 and revision=$3 returning ${columns}`,[binding,d.id,d.revision,state,outcome,sid,save?b.form:null]);
  if(!r.rowCount)stop('conflict');return {...r.rows[0],diagnostic} as Draft;
 });
 if(save||action==='delete'){
  if(!editable(current)||(!save&&b.confirm!==true))stop('locked');
  return save?move(current,'draft','saved'):move(current,'deleted','deleted');
 }
 if(!isForm(current.form)||staff&&!fixedUtility(current.form)||issues(current.form).length)stop('invalid');
 const inspect=async(sid:string)=>{
  const status=await inspectSubmission(current,sid);
  if(!status)stop('unresolved');
  if(status!=='unsubmitted')return move(current,'submitted','reconciled',sid,{stage:'check',kind:'confirmed',status});
  // Negative evidence cannot override a prior duplicate or a positive catalogue observation.
  if(current.history?.some(e=>e.diagnostic?.kind==='duplicate')||await run(async c=>(await c.query(`select 1
   from welmity_admin.whatsapp_live_templates t join welmity_admin.whatsapp_live_template_versions v on v.template_id=t.id
   where t.binding=$1 and (t.content_sid=$2 or v.snapshot->>'whatsappName'=$3)
   and v.snapshot->>'status' not in ('unknown','unsubmitted') limit 1`,[binding,sid,current.form.name])).rowCount))stop('contradiction');
  return null;
 };
 if(action==='reconcile'){
  if(['creating','approving'].includes(current.state)&&!current.settled)stop('busy');
  if(!['creating','create_unknown','approving','approval_unknown','created','approval_failed'].includes(current.state))stop('locked');
  let sid=current.sid;
  if(!sid){
   const candidates=await run(async c=>(await c.query(`select t.content_sid from welmity_admin.whatsapp_live_templates t
    join welmity_admin.whatsapp_live_template_versions v on t.id=v.template_id and t.revision=v.revision
    where t.binding=$1 and v.snapshot->>'name'=$2 and v.snapshot->>'isolated'='false' and t.content_sid<>$3 limit 2`,
    [binding,content(current.form,current.id).friendly_name,otp])).rows);
   if(candidates.length!==1)stop('unresolved');sid=String(candidates[0].content_sid);
  }
  const existing=await inspect(sid);if(existing)return existing;
  const proof:Diagnostic={stage:'check',kind:'unsubmitted'};
  if(['approval_unknown','approving'].includes(current.state)){
   if(!current.settled)stop('busy');
   if(current.outcome!=='reconciled')return move(current,'approval_unknown','reconciled',sid,proof);
  }
  return move(current,'created','retryable',sid,proof);
 }
 if(action!=='submit'||b.confirm!==true||b.name!==current.form.name)stop('confirmation');
 if(staff&&(!editable(current)||current.sid))stop('locked');
 // Fresh owner transaction per admission. Never use catalogue snapshots or the browser's state.
 const authorized=(reservation?:Draft)=>run(async c=>{
  if(staff)return await scoped(c,'gate',{revision:reservation?.revision??current.revision,state:reservation?.state??current.state,held:!!reservation})===true&&staffTemplateInfrastructure();
  if(reservation){
   const held=await c.query(`select 1 from ${table} where binding=$1 and id=$2 and revision=$3 and state=$4
    and updated_at>clock_timestamp()-interval '30 seconds'`,[binding,reservation.id,reservation.revision,reservation.state]);
   if(!held.rowCount)return false;
  }
  const gate=await templateControl(c).catch(()=>null);
  return gate?.application===true&&gate.infrastructure===true;
 });
 if(!await authorized())stop('disabled');
 if(!editable(current)&&!current.retryEligible)stop('locked');
 let d:Draft=current;
 if(!d.sid){
  const duplicate=await run(async c=>staff?scoped(c,'duplicate'):(await c.query(`select 1 from welmity_admin.whatsapp_live_templates t
    join welmity_admin.whatsapp_live_template_versions v on v.template_id=t.id and v.revision=t.revision
    where t.binding=$1 and v.snapshot->>'whatsappName'=$2 limit 1`,[binding,d.form.name])).rowCount);
  if(duplicate)stop('duplicate');
  if(!await verifyBinding())stop('identity');
  d=await move(d,'creating','reserved');
  const result=await providerWrite(d,()=>authorized(d));
  if(!result.sid)return move(d,result.outcome==='uncertain'?'create_unknown':'create_failed',result.outcome,null,result.diagnostic);
  d=await move(d,'created','created',result.sid);
 }else{
  const existing=await inspect(d.sid);if(existing)return existing;
 }
 // Keep the committed SID and resumable state if access changed during creation or inspection.
 if(!await authorized(staff?d:undefined))stop('disabled');
 d=await move(d,'approving','reserved');
 const result=await providerWrite(d,()=>authorized(d));
 return move(d,result.outcome==='accepted'?'submitted':result.outcome==='uncertain'?'approval_unknown':'approval_failed',result.outcome,d.sid,result.diagnostic);
}
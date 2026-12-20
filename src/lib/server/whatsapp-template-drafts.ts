import type {PoolClient} from 'pg';
import {transaction} from '../admin/db';
import {content,editable,isForm,issues,type Draft} from '../admin/whatsapp-template-builder';
import {catalogueIdentity} from './whatsapp-content-api';
import {inspectSubmission,providerWrite,verifyBinding,templateControl} from './whatsapp-template-submission';

type Auth=(c:PoolClient)=>Promise<string>;
export class DraftError extends Error{}
function stop(reason:string):never{throw new DraftError(reason)}
const columns='id,revision,form,state,content_sid as sid,created_at as created,updated_at as updated,outcome';
const table='welmity_admin.whatsapp_template_drafts';
export async function drafts(c:PoolClient){
 const {binding,otp}=catalogueIdentity();
 const rows=await c.query(`select d.*,v.snapshot->>'status' as provider,v.snapshot->>'reason' as reason,t.seen_at as observed
 from (select ${columns} from ${table} where binding=$1 and state<>'deleted') d
 left join welmity_admin.whatsapp_live_templates t on t.binding=$1 and t.content_sid=d.sid and t.content_sid<>$2
 left join welmity_admin.whatsapp_live_template_versions v on v.template_id=t.id and v.revision=t.revision and v.snapshot->>'isolated'='false'
 order by d.updated desc`,[binding,otp]);
 return {drafts:rows.rows};
}
export async function changeDraft(auth:Auth,b:Record<string,unknown>){
 const {binding,otp}=catalogueIdentity(),action=b.action;
 const run=<T>(fn:(c:PoolClient,user:string)=>Promise<T>)=>transaction(async c=>{
  const user=await auth(c);if(catalogueIdentity().binding!==binding)stop('identity');return fn(c,user);
 });
 const save=action==='save';
 if(save&&!isForm(b.form))stop('invalid');
 if(save&&b.id===undefined)return run(async(c,user)=>(await c.query(`insert into ${table}(binding,owner_id,form) values($1,$2,$3) returning ${columns}`,[binding,user,b.form])).rows[0]);
 if(typeof b.id!=='string'||!/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(b.id)||!Number.isSafeInteger(b.revision))stop('invalid');
 const current=await run(async c=>{
  const row=(await c.query(`select ${columns} from ${table} where id=$1 and revision=$2 and binding=$3 and state<>'deleted'`,[b.id,b.revision,binding])).rows[0] as Draft;
  if(!row)stop('conflict');return row;
 });
 // Every transition is fenced by the revision captured by the caller or preceding transaction.
 const move=(d:Draft,state:string,outcome:string,sid=d.sid)=>run(async c=>{
  const r=await c.query(`update ${table} set state=$4,outcome=$5,content_sid=$6,form=coalesce($7::jsonb,form)
   where binding=$1 and id=$2 and revision=$3 returning ${columns}`,[binding,d.id,d.revision,state,outcome,sid,save?b.form:null]);
  if(!r.rowCount)stop('conflict');return r.rows[0] as Draft;
 });
 if(save||action==='delete'){
  if(!editable(current)||(!save&&b.confirm!==true))stop('locked');
  return save?move(current,'draft','saved'):move(current,'deleted','deleted');
 }
 if(!isForm(current.form)||issues(current.form).length)stop('invalid');
 if(action==='reconcile'){
  if(['creating','approving'].includes(current.state)&&Date.now()-new Date(current.updated).getTime()<90000)stop('busy');
  if(!['creating','create_unknown','approving','approval_unknown','created','approval_failed'].includes(current.state))stop('locked');
  let sid=current.sid;
  if(!sid){
   const candidates=await run(async c=>(await c.query(`select t.content_sid from welmity_admin.whatsapp_live_templates t
    join welmity_admin.whatsapp_live_template_versions v on t.id=v.template_id and t.revision=v.revision
    where t.binding=$1 and v.snapshot->>'name'=$2 and v.snapshot->>'isolated'='false' and t.content_sid<>$3 limit 2`,
    [binding,content(current.form,current.id).friendly_name,otp])).rows);
   if(candidates.length!==1)stop('unresolved');sid=String(candidates[0].content_sid);
  }
  const result=await inspectSubmission(current,sid);
  if(result==='submitted')return move(current,'submitted','reconciled',sid);
  if(result==='unsubmitted'&&!current.sid)return move(current,'created','reconciled',sid);
  stop('unresolved');
 }
 if(action!=='submit'||b.confirm!==true||b.name!==current.form.name)stop('confirmation');
 // Fresh owner transaction per admission. Never use catalogue snapshots or the browser's state.
 const authorized=()=>run(async c=>{
  const gate=await templateControl(c).catch(()=>null);
  return gate?.application===true&&gate.infrastructure===true;
 });
 if(!await authorized())stop('disabled');
 if(!editable(current)&&!['created','approval_failed'].includes(current.state))stop('locked');
 let d=current;
 if(!d.sid){
  const duplicate=await run(async c=>(await c.query(`select 1 from welmity_admin.whatsapp_live_templates t
    join welmity_admin.whatsapp_live_template_versions v on v.template_id=t.id and v.revision=t.revision
    where t.binding=$1 and v.snapshot->>'whatsappName'=$2 limit 1`,[binding,d.form.name])).rowCount);
  if(duplicate)stop('duplicate');
  if(!await verifyBinding())stop('identity');
  d=await move(d,'creating','reserved');
  const result=await providerWrite(d,authorized);
  if(!result.sid)return move(d,result.outcome==='uncertain'?'create_unknown':'create_failed',result.outcome);
  d=await move(d,'created','created',result.sid);
 }else{
  const status=await inspectSubmission(d,d.sid);
  if(status==='submitted')return move(d,'submitted','reconciled');
  if(status!=='unsubmitted')stop('unresolved');
 }
 // Keep the committed SID and resumable state if access changed during creation or inspection.
 if(!await authorized())stop('disabled');
 d=await move(d,'approving','reserved');
 const result=await providerWrite(d,authorized);
 return move(d,result.outcome==='accepted'?'submitted':result.outcome==='uncertain'?'approval_unknown':'approval_failed',result.outcome);
}
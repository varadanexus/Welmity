import {leadGroups} from '../../lib/lead-groups';
export type Values=Record<string,string>;
type Source={status:string;priority:string;assigned_to:string|null;business:string;due:string|null;case_stage:string;case_owner:string;case_due:string|null;next_action:string|null;operational_details?:Values;fields:{key:string;value:string;label:string;choices?:Values}[]};
export function localTime(value:string|null){if(!value)return '';const d=new Date(value);return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
const labels:Values={status:'Lead status',priority:'Priority',assigned:'Assigned coordinator',reason:'Assignment reason',business:'Lead category',note:'Internal note',time:'Follow-up',complete:'Complete follow-up',outcome:'Outcome',caseStage:'Case stage',caseOwner:'Case coordinator',caseReason:'Case assignment reason',caseNext:'Next action',caseDue:'Case due'};
export function leadDraft(r:Source,draft:Values,owners:{id:string;display_name:string}[]){
 const base:Values={status:r.status,priority:r.priority,assigned:r.assigned_to??'',business:r.business,time:localTime(r.due),caseStage:r.case_stage??'',caseOwner:r.case_owner??'',caseDue:localTime(r.case_due),caseNext:r.next_action??''};
 for(const f of r.fields)if(f.key!=='business')base['field:'+f.key]=r.operational_details?.[f.key]??f.value;
 const value=(k:string)=>draft[k]??base[k]??'';
 const display=(k:string,v:string)=>{
  if(k==='assigned'||k==='caseOwner')return owners.find(x=>x.id===v)?.display_name??(v?'Current coordinator':'Unassigned');
  if(!v)return '—';
  if(k==='time'||k==='caseDue')return new Date(v).toLocaleString();
  if(k==='business')return leadGroups[v as keyof typeof leadGroups];
  return r.fields.find(f=>'field:'+f.key===k)?.choices?.[v]??v;
 };
 const changed=Object.keys(draft).filter(k=>draft[k].trim()!==(base[k]??'').trim());
 const rows=changed.map(key=>({key,label:labels[key]??r.fields.find(f=>'field:'+f.key===key)?.label??key,previous:display(key,base[key]??''),proposed:display(key,value(key))}));
 function payload(){
  const has=(k:string)=>changed.includes(k),ops:Record<string,unknown>[]=[],fields:Values={};
  for(const k of changed)if(k==='business'||k.startsWith('field:'))fields[k.replace(/^field:/,'')]=value(k).trim();
  if(Object.keys(fields).length)ops.push({op:'edit',fields});
  for(const op of ['priority','status','note'])if(has(op))ops.push({op,value:value(op).trim()});
  if(has('assigned')!==has('reason'))throw Error('Choose a different coordinator and enter the assignment reason.');
  if(has('assigned'))ops.push({op:'assign',value:value('assigned'),reason:value('reason')});
  if(has('time')){if(!value('time')||has('complete'))throw Error('Choose a new time or complete the existing follow-up.');ops.push({op:'schedule',value:new Date(value('time')).toISOString()})}
  if(has('outcome')&&!has('complete'))throw Error('Select Complete follow-up to save the outcome.');
  if(has('complete'))ops.push({op:'complete',value:value('outcome')});
  if(has('caseOwner')!==has('caseReason'))throw Error('Choose a different case coordinator and enter the reason.');
  if(changed.some(k=>k.startsWith('case')))ops.push({op:'case',value:value('caseStage'),coordinator:value('caseOwner'),reason:value('caseReason'),next:value('caseNext'),due:value('caseDue')?new Date(value('caseDue')).toISOString():null});
  return ops;
 }
 return {rows,value,payload};
}

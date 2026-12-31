import type {ReactNode} from 'react';

const groups = {
 Identity:['name','hospital','reference','hospital_id','id','designation','branch_name'],
 Profile:['primary','specialties','types','city','state','country','hospital_type','group_label','group','focus'],
 Lifecycle:['registration','verification','verified','affiliation','partnership','portal','publication','listing','status','stage','priority','renewal'],
 Management:['managers','employee','next','follow_up','version','revision','updated'],
};

// Only render fields passed by the caller, never enumerate the raw record.
export function RegisterRow({columns,label,render,actions,secondary=[],detailLabel}:{
 columns:string[];label:(key:string)=>string;render:(key:string)=>ReactNode;
 actions?:ReactNode;secondary?:string[];detailLabel:string;
}){
 const taken=new Set<string>();
 const fields=(keys:string[])=><dl>{keys.map(k=><div key={k}><dt>{label(k)}</dt><dd>{render(k)}</dd></div>)}</dl>;
 const blocks=Object.entries(groups).map(([title,keys])=>{
  const visible=keys.filter(k=>columns.includes(k)&&!secondary.includes(k));
  visible.forEach(k=>taken.add(k));
  if(!visible.length&&!(title==='Identity'&&actions))return null;
  return <div key={title} className="er-group" data-group={title}><strong>{title}</strong>
   {title==='Identity'&&actions&&<div className="er-actions">{actions}</div>}
   {!!visible.length&&fields(visible)}</div>;
 });
 const extra=columns.filter(k=>!taken.has(k));
 return <div className="er-row" role="listitem"><div className="er-groups">{blocks}</div>
  {!!extra.length&&<details><summary aria-label={'More details for '+detailLabel}>More details · {extra.length}</summary>{fields(extra)}</details>}
 </div>;
}
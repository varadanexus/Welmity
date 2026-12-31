'use client';
import {stages} from '../../lib/admin/partnership';
import {reference,text,type Row} from './hospital-partnerships';

export function Portfolio({rows,financial,drill}:{rows:Row[];financial:boolean;drill:(k:string,v:string)=>void}){
 const sections=[['Relationship portfolio','Hospitals','Relationships','Non-partner','Unknown','Pending classification'],['Acquisition & negotiations','Discussion','Negotiation'],['Contractual readiness',...(financial?['Terms agreed']:[]),'Agreement preparation','Agreement execution pending'],['Active & historical partnerships',...stages.slice(5)],['Follow-ups & renewals','Overdue follow-up','Upcoming renewal','Overdue renewal']];
 return <><p>Hospitals count distinct campuses. Other indicators count scopes, with one recorded hospital status for campuses without a scope. Unknown does not mean non-partner.</p>
 <div className="pt-analytics">{sections.map(([title,...keys])=><section key={title}><h3>{title}</h3>{keys.map(v=>{
  const k=v==='Hospitals'?'Portfolio':stages.includes(v)||['Unknown','Pending classification'].includes(v)?'Lifecycle':'Reminders';
  return <button key={v} onClick={()=>drill(k,v)}>{v}<strong>{text(rows.find(r=>r.k===k&&r.label===v)?.n??0)}</strong></button>
 })}</section>)}</div>
 <h2>Portfolio distribution</h2><div className="pt-analytics">{['Group','State','City','Specialty','Manager','Acquired','Converted'].map(k=>{
  const entries=rows.filter(r=>r.k===k),trend=['Acquired','Converted'].includes(k);
  if(trend)entries.sort((a,b)=>text(b.label).localeCompare(text(a.label)));
  return <section key={k}><h3>{k} · {trend?'12 months':'top 25'}</h3>{!entries.length&&<p>No matching activity.</p>}{entries.map(r=><button key={text(r.label)} onClick={()=>drill(k,text(r.label))}><span>{text(r.label)}<meter value={Number(r.n)} max={Math.max(...entries.map(x=>Number(x.n)))}/></span><strong>{text(r.n)}</strong></button>)}</section>
 })}</div></>;
}
const pipelineGroups=[
 ['Acquisition & Negotiation','Non-partner','Discussion','Negotiation'],
 ['Contractual Readiness','Agreement preparation','Agreement execution pending'],
 ['Partnership Lifecycle','Active','Suspended','Expired','Terminated'],
 ['Classification Required','Unknown','Pending classification']
];
export function Board({rows,stage,open,transition}:{rows:Row[];stage:string;open:(id:string)=>void;transition?: (id:string)=>void}){
 const counts=rows[0]?.lane_counts as Row|undefined;
 return <><p>Cards on this page / matching records per stage. Open Lifecycle to record a change.</p><div className="pt-board">{pipelineGroups.map(([title,...lanes])=>{
  if(stage&&!lanes.includes(stage))return null;
  return <section key={title}><h3>{title}</h3><div className="pt-lanes">{(stage?[stage]:lanes).map(k=>{
  const cards=rows.filter(r=>r.stage===k);
  return <details open key={k}><summary><span>{k}</span><strong>{cards.length} / {text(counts?.[k]??0)}</strong></summary>{!cards.length&&<p>No cards on this page.</p>}{cards.map(r=><div key={text(r.id||r.site)}>
   <small>{text(r.hospital_id)} · {text(r.provenance)}</small><h4>{text(r.hospital)}</h4>
   {r.id!=null&&<button onClick={()=>open(text(r.id))}>{reference(r.id)}</button>}<p>{text(r.name)} · {text(r.types)||'Unclassified'}</p>
   <p>{k}<br/>Managers: {text(r.managers)||'None visible'}<br/>Follow-up: {text(r.follow_up)||'Not scheduled'}</p>
   {!!r.late&&<b>Follow-up overdue </b>}{!!r.overdue&&<b>Renewal overdue </b>}{!!r.upcoming&&<b>Renewal due </b>}
   {r.id!=null&&transition&&k!=='Terminated'&&<button onClick={()=>transition(text(r.id))}>Lifecycle →</button>}
  </div>)}</details>
  })}</div></section>
 })}</div></>;
}
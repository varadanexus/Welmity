'use client';
import {text,label,type Row} from './hospital-partnerships';
import {dateText} from './partnership-commercial';

export const phases:[string,number,number][]=[['Relationship setup',1,3],['Negotiations',4,5],['Commercial arrangements',6,9],['Contractual readiness',10,11],['Relationship lifecycle',12,14]];
export const steps=['','Partnership overview','Partnership scope & classification','Managers & hospital representatives','Negotiation rounds & proposals','Communications & follow-ups','Commercial terms','Commercial versions & comparisons','Commercial calculation preview','Legal, ethics & tax review','Agreement preparation','Final review & contractual readiness','Lifecycle management','Renewals & amendments','Activity & audit history'];
export function Brief({p,can,jump,final}:{p:Row;can:(k:string)=>boolean;jump:(n:number)=>void;final:boolean}){
 const d=p.details as Row,versions=(p.versions||[]) as Row[],managers=p.managers as Row[],reps=p.representatives as Row[];
 const missing=['preparation','signatories','execution'].filter(k=>!d[k]),pending=versions.filter(v=>!['Terminated','Rejected','Awaiting execution'].includes(text(v.state)));
 const actions:[number,string][]=[];
 if(!managers.length&&p.completeManagers)actions.push([3,'Assign a primary manager (optional)']);
 if(can('financial')&&!versions.length)actions.push([6,'Record proposed terms']);
 if(pending.length)actions.push([can('review')?9:7,'Review open commercial versions']);
 if(missing.length)actions.push([10,'Complete preparation: '+missing.map(label).join(', ')]);
 if(p.follow_up)actions.push([5,'Follow up · '+dateText(p.follow_up)]);
 const card=(n:number,title:string,body:string)=><button key={title} onClick={()=>jump(n)}><strong>{title} ↗</strong><span>{body||'Not recorded'}</span></button>;
 return <><section className="pt-box"><h3>{final?'Outstanding actions':'Recommended next action'}</h3>
 {['Terminated','Expired'].includes(text(p.stage))?'Historical relationship · review lifecycle and expiry.':actions.length?<div className="pt-bar">{actions.slice(0,final?actions.length:1).map(([n,v])=><button key={n} onClick={()=>jump(n)}>{v} →</button>)}</div>:'Review the current relationship before any further action.'}
 <p>Preparation {missing.length?'incomplete':'details recorded'}. No execution or activation here. Agreed terms are not executed contracts.</p></section>
 <div className="pt-brief">{card(2,'Contractual scope',[p.name,d.types,d.custom].filter(Boolean).join(' · '))}{card(12,'Lifecycle',text(p.stage))}
 {card(3,'Relationship team',managers.map((x,i)=>(p.completeManagers?(i?'Additional: ':'Primary: '):'')+text(x.name)).join(' · ')||'No visible assignments')}
 {card(3,'Hospital representatives',reps.map(x=>text(x.name)).join(' · ')||'No visible representatives')}
 {card(4,'Latest negotiation',can('history')?text(p.negotiation):'History restricted')}{card(5,'Follow-up',p.follow_up?dateText(p.follow_up):'Not scheduled')}
 {card(13,'Renewal',p.renewal||p.expires?dateText(p.renewal||p.expires)+' · '+text(p.warning)+' days’ warning':'Not scheduled')}
 {card(10,'Agreement preparation',`Reference: ${d.preparation||'Missing'} · Signatories: ${d.signatories||'Missing'} · Requirements: ${d.execution||'Missing'}`)}
 {can('financial')&&card(7,'Current commercial versions',versions.map(v=>`V${v.version} · ${v.model} · ${v.scope} · ${v.state} · Legal: ${v.legal} / Ethics: ${v.ethics} / Tax: ${v.taxReview}`).join('\n')||'No terms recorded')}
 </div></>;
}
export function Activity({row}:{row:Row}){
 const d=row.detail as Row,s=row.snapshot as Row;
 return <><strong>{row.round_no?'Round '+row.round_no+' · ':''}{text(d.kind||label(text(row.action)))}</strong><p>{text(row.employee)||'Restricted employee'} · {text(row.designation)} · {new Date(text(row.happened)).toLocaleString()}</p>
 {['negotiate','communicate'].includes(text(row.action))&&<><p>Responsible: {text(d.responsible||row.employee)||'—'} · Representative: {text(d.representative)||'—'}</p><p>{text(d.summary)} · Response: {text(d.response)||'Not recorded'}</p><p>{text(d.review)||'Review not recorded'} · Follow-up: {dateText(s.follow_up)}</p>{!!row.linked_version&&<p>Proposed terms · {text(row.linked_version)}</p>}</>}</>;
}
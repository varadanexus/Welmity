'use client';
import {Fields,IdentityMark} from '@/components/portal/register';
import {blank} from '@/lib/schedule-request';
import {canEdit,nameOf,type Row} from './navigation';
import type {Portal} from './use-portal';

function phase(w:Row){
 let today:string;
 try{today=new Date().toLocaleDateString('sv-SE',{timeZone:w.zone||'UTC'})}catch{return 'Check time zone'}
 return w.starts_on>today?'Upcoming':w.expires_on&&w.expires_on<today?'Ended':'Current';
}
export function DoctorCard({x,c}:{x:Row;c:Portal}){
 const d=c.data!,hours=c.active==='schedules',register=c.active==='doctors',scope=d.scope;
 const editable=canEdit('doctors',scope),changeable=editable&&(d.test||x.professionally_eligible)&&!x.more_hours;
 const kind=hours?'Schedule change':'Affiliation change',windows:Row[]=x.windows||[];
 function propose(w?:Row){
  const change=w?{...blank(w.zone),action:'Replace',target:w.key,days:[w.day],start:w.start_time,end:w.end_time,mode:w.mode,duration:String(w.duration_minutes),until:w.expires_on}:blank(x.branch_zone||windows[0]?.zone);
  c.start({baseline:x,payload:{change_type:kind,affiliation_id:x.affiliation_id,record_version:x.record_version,
   ...(hours?{changes:[change]}:{department:x.department,designation:x.designation,amendment:'Amend'}),subject:`${kind} · ${x.name}`}});
 }
 return <article className="rg-card">
  <div className="rg-head"><IdentityMark name={x.name}/><div><h3>{x.name}</h3><small>{x.reference||'Branch doctor'}</small></div>
   <b className="rg-state">{d.test?'TEST · Practice only':x.professionally_eligible?'Confirmed · Eligible':'Confirmed · Not currently eligible'}</b></div>
  <Fields items={{Designation:x.designation,Department:x.department,...(hours?{Specialty:x.specialties?.map((s:string)=>s.replaceAll('-',' ')).join(', ')}:{}),'Hospital / branch':nameOf(scope),'Affiliation validity':`${x.starts_on||'Not recorded'} – ${x.expires_on||'Open ended'}`}}/>
  {hours&&<><div className="rg-boxes">{windows.map(w=><div className="rg-window" key={w.key}>
   <div className="rg-head"><div><small>Every {w.day}</small><h3>{w.start_time} – {w.end_time}</h3></div><b className="rg-state">{phase(w)}</b></div>
   <Fields items={{'Time zone':w.zone,Mode:w.mode,Duration:`${w.duration_minutes} min`,From:w.starts_on,Through:w.expires_on}}/>
   {w.periods?.map((p:Row,i:number)=><Fields key={i} items={{Exception:p.type,From:p.from,Through:p.until,Hours:p.start?`${p.start} – ${p.end}`:'Not available'}}/>)}
   {changeable&&<button className="ep-primary" onClick={()=>propose(w)}>Request schedule change</button>}
  </div>)}</div>
  {!windows.length&&<p>{d.test?'No current TEST windows.':'No active consultation windows.'}</p>}
  {x.more_hours&&<p>Showing the first 40 windows. Contact WELMITY to review the full schedule.</p>}
  {changeable&&<div><button onClick={()=>propose()}>{windows.length?'Propose additional hours':'Request schedule change'}</button></div>}</>}
  {register?<div className="ep-tools">{['affiliations','schedules'].map(id=><button key={id} onClick={()=>c.go(id,{doctorFilter:x.name})}>{id==='schedules'?'View schedule':'View affiliation'}</button>)}</div>:!hours&&editable&&<div><button className="ep-primary" onClick={()=>propose()}>Request affiliation change</button></div>}
 </article>;
}
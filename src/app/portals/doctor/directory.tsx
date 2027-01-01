import {Fields,IdentityMark} from '@/components/portal/register';
import {Card,stamp} from '@/components/portal/ui';
import type {Affiliation,DoctorSession,Navigate} from '@/lib/doctor-portal';

const period=(from?:string|null,until?:string|null)=>[from&&`From ${stamp(from)}`,until&&`Until ${stamp(until)}`].filter(Boolean).join(' · ')||'Not provided';
function Hours({site}:{site:Affiliation}){
 return <div className="dc-stack"><h3>Recurring consultation hours</h3>
  {site.hours?.length?site.hours.map((w,index)=><div className="dc-window" key={index}>
   <strong>{w.day} · {w.start}–{w.end}</strong>
   <span>{w.zone||'Time zone not supplied'} · {w.mode} · {w.minutes} min</span>
   <small>{period(w.from,w.until)}</small>
   {w.status==='draft'&&<small>TEST draft · Not bookable</small>}
  </div>):<p>No consultation hours available for this affiliation.</p>}
  {site.more&&<p>Showing the first 24 windows. Contact WELMITY for the full schedule.</p>}
 </div>;
}
export default function Directory({data,go}:{data:DoctorSession;go:Navigate}){
 if(data.page==='profile')return <>
  <Card title="Professional information"><Fields items={{Name:data.name,'Permanent doctor ID':data.reference,Designation:data.designation}}/><p>Read only · Contact WELMITY for corrections.</p></Card>
  <Card title="Professional record">{['Qualifications & experience','Specialties & clinical expertise','Registrations, licences & credentials','Public profile'].map(name=><div className="dc-row dc-line" key={name}>{name}<small>Unavailable</small></div>)}</Card>
 </>;
 const schedule=data.page==='schedule',visible=data.scopes.filter(s=>!data.workspace||data.workspace===s.id);
 return <>
  {visible.length?<div className="dc-grid">{visible.map(s=><article className="dc-site" key={s.id}>
   <div className="dc-identity"><IdentityMark name={s.hospital||s.name} src={s.logo}/><div><h2>{s.hospital||s.name}</h2><p>{[s.branch,s.location].filter(Boolean).join(' · ')||'Location unavailable'}</p></div></div>
   <div className="dc-row"><strong>{data.name}</strong><span className="dc-state">{s.status}</span></div>
   {!schedule&&<Fields items={{Designation:s.designation,Department:s.department,'Affiliation validity':period(s.from,s.until)}}/>}
   <Hours site={s}/>
   <button onClick={()=>go(schedule?'affiliations':'schedule',s.id)}>{schedule?'View affiliation':'My schedule'} <span aria-hidden>→</span></button>
  </article>)}</div>:<Card title="Hospital affiliations"><p>No affiliations available for this account.</p></Card>}
  {schedule&&<Card title="Changes & leave"><p>Upcoming changes, leave requests and availability updates are not available yet. Hours shown are read only.</p></Card>}
 </>;
}
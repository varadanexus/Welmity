import Glyph from '@/app/admin/command-icons';
import {Card,Icon,Metric,initials} from '@/components/portal/ui';
import {destination,type DoctorSession,type Navigate} from '@/lib/doctor-portal';

export default function Overview({data,go}:{data:DoctorSession;go:Navigate}){
 if(data.mode==='restricted')return <Card title="Account active · clinical access restricted"><p>Your account is activated. Clinical access requires current professional verification, registration and a confirmed affiliation with an eligible WELMITY hospital. Contact WELMITY to review your eligibility.</p><button onClick={()=>go('settings')}>Account settings</button></Card>;
 const pending=data.scopes.filter(s=>s.status.toLowerCase()==='pending');
 const shortcuts=(['appointments','patients','prescriptions','schedule'] as const).filter(id=>data.pages.includes(id));
 return <>
  <p className="dc-intro">Your clinical workspace for consultations, patient care and hospital schedules.</p>
  <section className="dc-hero"><span className="dc-initials">{initials(data.name)}</span>
   <div><small>{data.reference||'Professional workspace'}</small><h2>{data.name}</h2>{data.designation}</div>
   {data.pages.includes('profile')&&<button onClick={()=>go('profile')}>My profile <Icon name="arrow"/></button>}
  </section>
  {data.mode==='applicant'?<Card title="Free onboarding"><p>Applications are not yet open. Professional access requires verification and an eligible confirmed hospital affiliation.</p></Card>:<>
   <div className="dc-board">
    <Card title="Next consultation" action={<Glyph name="schedules" size={26}/>}>
     <p>Consultation details are unavailable until WELMITY appointment coordination is connected.</p>
     {data.pages.includes('appointments')&&<button className="dc-primary" onClick={()=>go('appointments')}>View appointments <Icon name="arrow"/></button>}
    </Card>
    {shortcuts.length>0&&<Card title="Quick actions"><div className="dc-quick">{shortcuts.map(id=><button key={id} onClick={()=>go(id)}><Icon name={destination(id).icon}/>{destination(id).label}</button>)}</div></Card>}
   </div>
   <section className="dc-stack"><h2>Clinical overview</h2><div className="dc-metrics">
    <Metric icon="clock" label="Today’s appointments" value="Unavailable"/>
    <Metric icon="doctor" label="Upcoming consultations" value="Unavailable"/>
    <Metric icon="heart" label="Assigned patients" value="Unavailable"/>
    <Metric icon="file" label="New reports" value="Unavailable"/>
   </div></section>
   <Card title="Pending actions">
    {data.pages.includes('affiliations')&&pending.map(s=><button className="dc-notice" key={s.id} onClick={()=>go('affiliations',s.id)}><Icon name="hospital"/>Affiliation pending · {s.name}<Icon name="arrow"/></button>)}
    <div className="dc-row">Pending notes or prescriptions <small>Unavailable</small></div>
   </Card>
  </>}
  {data.pages.includes('notifications')&&<button className="dc-notice" onClick={()=>go('notifications')}><Icon name="bell"/>Notifications unavailable<Icon name="arrow"/></button>}
 </>;
}
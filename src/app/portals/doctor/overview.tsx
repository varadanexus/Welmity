import {IdentityMark} from '@/components/portal/register';
import {Card,Icon} from '@/components/portal/ui';
import {destination,type DoctorSession,type Navigate} from '@/lib/doctor-portal';

export default function Overview({data,go}:{data:DoctorSession;go:Navigate}){
 return <>
  <section className="dc-hero"><IdentityMark name={data.name}/><div><small>{data.reference||'Applicant'}</small>
   <h2>{data.name}</h2>{data.designation||'Professional workspace'}</div></section>
  {data.mode==='applicant'?<Card title="Free onboarding"><p>Applications are not yet open. Professional access requires verification and an eligible confirmed hospital affiliation.</p></Card>:<>
   <div className="dc-quick">{(['appointments','patients','schedule'] as const).map(id=><button key={id} onClick={()=>go(id)}><Icon name={destination(id).icon}/>{destination(id).label}</button>)}</div>
   <div className="dc-grid">
    <Card title="Next consultation"><p>Unavailable until WELMITY appointment coordination is connected.</p><button onClick={()=>go('appointments')}>View appointments <Icon name="arrow"/></button></Card>
    <Card title="Today’s overview"><dl className="dc-list">{['Today’s appointments','Upcoming consultations','Assigned patients','New reports','Pending notes or prescriptions'].map(label=><div key={label}><dt>{label}</dt><dd>Unavailable</dd></div>)}</dl></Card>
   </div>
  </>}
  <button className="dc-notice" onClick={()=>go('notifications')}><Icon name="bell"/>Notifications unavailable<Icon name="arrow"/></button>
 </>;
}
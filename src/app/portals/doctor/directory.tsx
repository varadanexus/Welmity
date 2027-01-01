import {Fields} from '@/components/portal/register';
import {Card,Badge} from '@/components/portal/ui';
import type {DoctorSession} from './navigation';

export default function Directory({data}:{data:DoctorSession}){
 if(data.page==='profile')return <Card title="Permanent doctor identity"><Fields items={{'Doctor ID':data.reference,Name:data.name,Designation:data.designation}}/>
  <p>Read only. Changes require a separate professional review.</p></Card>;
 const visible=data.scopes.filter(s=>!data.workspace||data.workspace===s.id);
 return visible.length?<>{visible.map(s=><Card key={s.id} title={s.name} action={<Badge>{s.status}</Badge>}>
  <Fields items={{Doctor:data.name,'Doctor ID':data.reference,'Affiliation status':s.status}}/>
 </Card>)}</>:<Card title="Hospital affiliations"><p>No eligible affiliations to display.</p></Card>;
}
import {Fields} from '@/components/portal/register';
import {Card,stamp} from '@/components/portal/ui';
import type {DoctorSession} from '@/lib/doctor-portal';

export default function Account({data,logout}:{data:DoctorSession;logout:()=>Promise<void>}){
 return <>
  <Card title="Account & security"><Fields items={{Identity:data.name,Access:data.mode==='test'?'TEST · read only':data.mode,'Session valid until':stamp(data.expires)}}/>
   <p>Signing out closes this external session across workspaces.</p><button className="dc-primary" onClick={()=>void logout()}>Sign out</button></Card>
  <Card title="Preferences & language"><p>Language: English. The desktop navigation remembers its size on this device.</p><p>Language changes and additional security controls are not yet available.</p><a href="/contact">Help &amp; support</a></Card>
 </>;
}
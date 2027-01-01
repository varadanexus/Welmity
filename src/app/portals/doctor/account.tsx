import {Fields} from '@/components/portal/register';
import {Card,stamp} from '@/components/portal/ui';
import type {DoctorSession} from './navigation';

export default function Account({data,logout}:{data:DoctorSession;logout:()=>Promise<void>}){
 return <Card title="Current session"><Fields items={{Identity:data.name,Access:data.mode==='test'?'TEST · read only':data.mode,'Session valid until':stamp(data.expires)}}/>
  <p>Account changes are unavailable. Signing out closes this external session across workspaces.</p>
  <button onClick={()=>void logout()}>Sign out</button></Card>;
}
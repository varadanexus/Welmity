'use client';
import StaffRegister from './staff-register';
import EmsLimits from './ems-limits';
import StaffLifecyclePanel from './staff-lifecycle-panel';
type Row=Record<string,unknown>;
type Request=(path:string,b:Row,signal?:AbortSignal)=>Promise<any>;
export default function AuthoritativeStaffRegister(props:{module:string;rows:Row[];owner:boolean;profileDelegate?:boolean;sessionDelegate?:boolean;edit:(r:Row)=>void;request:Request}){
  return <>{props.module==='users'&&props.owner&&<EmsLimits rows={props.rows} request={props.request}/>}{props.module==='users'&&<StaffLifecyclePanel request={props.request} owner={props.owner}/>}<StaffRegister {...props}/></>;
}
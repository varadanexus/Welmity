'use client';
import {useState} from 'react';
import StaffRegister,{ProfileView} from './staff-register';
import EmsLimits from './ems-limits';
import StaffLifecyclePanel from './staff-lifecycle-panel';
type Row=Record<string,unknown>;
type Request=(path:string,b:Row,signal?:AbortSignal)=>Promise<any>;
export default function AuthoritativeStaffRegister(props:{module:string;rows:Row[];owner:boolean;profileDelegate?:boolean;sessionDelegate?:boolean;edit:(r:Row)=>void;request:Request;refresh:()=>void}){
 const [selected,open]=useState<unknown>();
 const profile=props.rows.find(r=>r.id===selected&&selected!==undefined);
 if(props.module!=='users')return <StaffRegister {...props}/>;
 return <><StaffLifecyclePanel request={props.request} rows={props.rows} owner={props.owner} edit={props.edit} profile={r=>open(r.id)} reload={props.refresh}/>
 {profile&&<ProfileView key={String(profile.id)} r={profile} owner={props.owner} request={props.request} profileDelegate={!!props.profileDelegate} sessionDelegate={!!props.sessionDelegate} close={()=>open(undefined)}/>}
 {props.owner&&<EmsLimits rows={props.rows} request={props.request}/>}</>;
}
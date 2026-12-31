'use client';
import {createContext,useContext,useState} from 'react';
type Authority={is_owner:boolean;permissions:readonly string[]};
export const RegisterAuthority=createContext<Authority|null>(null);
type Row=Record<string,unknown>;
export function RecordLifecycle({module:m,row,request,refresh,close,disabled,synthetic}:{module:string;row:Row|null;request:(path?:string,body?:Row)=>Promise<unknown>;refresh:()=>void;close:()=>void;disabled:boolean;synthetic?:boolean}){
 const can=useRegisterActions(m),[busy,wait]=useState(false),[error,note]=useState('');
 const operation=row?.status==='archived'?'restore':'archive';
 if(!row||!can(operation))return null;
 const {id,version}=row;
 async function run(){
  if(disabled||busy)return;
  wait(true);note('');
  try{await request('',{action:'save',module:m,operation,id,version,edit:true,synthetic});close();refresh()}
  catch(e){note((e as Error).message)}finally{wait(false)}
 }
 return <div className="wa-actions"><button type="button" className="wa-secondary" disabled={disabled||busy} onClick={()=>void run()}>{operation==='restore'?'Restore':'Archive'}</button>{error&&<p role="alert" className="wa-error">{error}</p>}</div>
}
export function useRegisterActions(module:string){
 const actor=useContext(RegisterAuthority);
 return (op:string)=>!!actor&&(actor.is_owner||actor.permissions.includes(module+'.'+op)&&
  (module==='doctors'&&['file-view','file-download','file-highly-restricted','export'].includes(op)||module==='hospitals'&&op.startsWith('file-')||['read','financial','history','detail','purge'].includes(op)||actor.permissions.includes(module+'.write')));
}
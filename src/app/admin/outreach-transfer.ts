'use client';
import {useRouter} from 'next/navigation';
import {moduleHref,type CommandActor} from './command-navigation';

type Payload={to?:string;subject?:string;content?:string;phone?:string;emails?:string[]};
let current:{target:string;scope:string;payload:Payload;until:number}|undefined;
export function useOutreachTransfer(actor:CommandActor){
 const router=useRouter();
 return (target:string,payload:Payload)=>{
  const scope=actor.is_owner?'owner':actor.id;
  if(!scope)return;
  const entry={target,scope,payload,until:Date.now()+60000};current=entry;
  setTimeout(()=>{if(current===entry)current=undefined},60000);
  router.push(moduleHref(target));
 };
}
export function takeOutreach(target:string,scope:string){
 const value=current;if(!value||value.target!==target)return;
 current=undefined;
 if(value.scope===scope&&value.until>Date.now())return value.payload;
}
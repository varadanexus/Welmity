import {useEffect,useState} from 'react';
import type {Part,Summary} from '../../lib/admin/command-summary';

type Flight={controller:AbortController;promise:Promise<Summary>;users:number};
const flights=new Map<string,Flight>();
function subscribe(scope:string,part:Part,revision:number){
 const key=JSON.stringify([scope,part,revision]);
 let flight=flights.get(key);
 if(!flight){
  if(flights.size>=9){
   const oldest=flights.entries().next().value;
   if(oldest){flights.delete(oldest[0]);oldest[1].controller.abort()}
  }
  const controller=new AbortController();
  const promise=fetch('/api/welmity-admin?module=dashboard',{
   credentials:'same-origin',cache:'no-store',signal:controller.signal,
   headers:{'x-welmity-summary':part,'x-welmity-scope':scope}
  }).then(async response=>{
   if(response.status===401&&!controller.signal.aborted)window.location.replace('/admin?sessionExpired=1');
   if(!response.ok)throw Object.assign(Error('Summary unavailable'),{status:response.status});
   return await response.json() as Summary;
  }).finally(()=>{if(flights.get(key)?.controller===controller)flights.delete(key)});
  flight={controller,promise,users:0};flights.set(key,flight);
 }
 const current=flight;current.users++;
 return {promise:current.promise,leave(){
  if(--current.users===0)queueMicrotask(()=>{
   if(!current.users&&flights.get(key)===current){flights.delete(key);current.controller.abort()}
  });
 }};
}

// Only the mounted dashboard retains its snapshot. Activity hide/show restarts
// the read, and the parent remounts this state on any actor projection change.
export function useCommandPart(scope:string,part:Part,revision:number){
 const [result,set]=useState<{scope:string;part:Part;data:Summary|null}>();
 useEffect(()=>{
  if(!scope)return;
  let live=true;
  const request=subscribe(scope,part,revision);
  request.promise.then(data=>{if(live)set({scope,part,data})},error=>{
   if(live)set(old=>old?.scope===scope&&old.part===part&&![401,403,404].includes(error.status)?old:{scope,part,data:null});
  });
  return()=>{live=false;request.leave()};
 },[scope,part,revision]);
 return scope&&result?.scope===scope&&result.part===part?result.data:undefined;
}
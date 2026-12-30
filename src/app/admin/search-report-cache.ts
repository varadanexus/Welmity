'use client';
import {useEffect,useState} from 'react';
import {useSnapshotRead} from './use-safe-refresh';
import type {Request,Body,Report} from '../../lib/admin/intelligence';

export type Period={provider:string;channel:string;from:string;to:string};
type Entry={time:number;data:unknown};
type Flight={controller:AbortController;promise:Promise<unknown>};
// One store per mounted, permission-keyed workspace. Never persist private reports.
export function reportCache(request:Request){
 const entries=new Map<string,Entry>(),pending=new Map<string,Flight>();
 const send=(period:Period,op:string,args:Body={},signal?:AbortSignal)=>request('',{...period,...args,page:'search-performance',action:'search',op},signal);
 function read(key:string,period:Period,slice:string){
  const existing=pending.get(key);
  if(existing)return existing.promise;
  const controller=new AbortController();
  const promise=send(period,'list',{slice},controller.signal).then(data=>{
   if(!controller.signal.aborted){
    entries.delete(key);entries.set(key,{time:Date.now(),data});
    if(entries.size>12)entries.delete(entries.keys().next().value!);
   }
   if(controller.signal.aborted)throw new DOMException('Cancelled','AbortError');
   return data;
  }).catch(e=>{
   if(e.status===401||e.status===403)clear();
   throw e;
  }).finally(()=>{if(pending.get(key)?.controller===controller)pending.delete(key)});
  pending.set(key,{controller,promise});return promise;
 }
 function pause(){
  for(const {controller} of pending.values())controller.abort();
  pending.clear();
 }
 function clear(keep=false){
  pause();
  if(keep)for(const entry of entries.values())entry.time=0;
  else entries.clear();
 }
 function queued(period:Period,board:Report){
  const current=reportKey(period,'date');
  for(const [key,flight] of pending){
   const [provider,,,,slice]=JSON.parse(key);
   if(provider===period.provider&&slice==='date'){flight.controller.abort();pending.delete(key)}
  }
  for(const [key,entry] of entries){
   const [provider,,,,slice]=JSON.parse(key);
   if(provider===period.provider&&slice==='date')entry.data={...(entry.data as Report),queue:'Queued'};
  }
  if(!entries.has(current))entries.set(current,{time:0,data:{...board,queue:'Queued'}});
 }
 return {entries,send,read,clear,queued,pause};
}
const reportKey=(p:Period,slice:string)=>JSON.stringify([p.provider,p.channel,p.from,p.to,slice]);
export type Store=ReturnType<typeof reportCache>;
export type Source={period:Period;store:Store;epoch:number};
export function useReport<T>({period,store,epoch}:Source,slice:string){
 const key=reportKey(period,slice);
 const [result,set]=useState<{key:string;epoch:number;data?:T;error?:string}>();
 useSnapshotRead(background=>{
  let live=true;
  if(!slice)return;
  const entry=store.entries.get(key);
  if(!background&&entry&&Date.now()-entry.time<30000){set({key,epoch,data:entry.data as T});return}
  store.read(key,period,slice).then(data=>{if(live)set({key,epoch,data:data as T})},e=>{
   if(live&&e.name!=='AbortError'){
    const forbidden=[401,403,404].includes(e.status);
    if(forbidden)store.entries.delete(key);
    if(!background||forbidden)set({key,epoch,error:e.message||'Report unavailable.'});
   }
  });
  return ()=>{live=false};
 },[key,period,slice,store,epoch],'search');
 const match=result?.key===key&&result.epoch===epoch;
 const data=store.entries.get(key)?.data as T|undefined;
 return {data:data??(match?result?.data:undefined),loading:!!slice&&!match,error:match?result?.error:undefined};
}
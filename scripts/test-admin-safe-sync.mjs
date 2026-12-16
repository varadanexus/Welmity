import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
// Run the actual hook with a tiny deterministic fake browser/React harness.
let source=readFileSync('src/app/admin/use-safe-refresh.ts','utf8');
source=stripTypeScriptTypes(source,{mode:'strip'}).replace(/import \{useEffect,useRef,useState\} from 'react';/,'').replace('export default function','function');
let now=100000;const realNow=Date.now;Date.now=()=>now;
const handlers=new Map();let timer,cleanup,focused=null,editing=false,visibility='visible',focus=true,online=true,status='idle';
const target={addEventListener(k,f){if(!handlers.has(k))handlers.set(k,new Set());handlers.get(k).add(f)},removeEventListener(k,f){handlers.get(k)?.delete(f)}};
class Element{closest(){return this;}}
const document={...target,get visibilityState(){return visibility},hasFocus:()=>focus,querySelector:()=>editing?{}:null,get activeElement(){return focused}};
const window={...target,setInterval(fn){timer=fn;return 1},clearInterval(){timer=null}};
const navigator={get onLine(){return online}};
const useRef=current=>({current});const useState=v=>[v,x=>{status=x}];const useEffect=fn=>{cleanup=fn()};
const hook=new Function('useEffect','useRef','useState','document','window','navigator','Element',source+'\nreturn useSafeRefresh;')(useEffect,useRef,useState,document,window,navigator,Element);
const settle=()=>new Promise(r=>setImmediate(r));
let reads=0,applied=0,release;
try{
 hook(async allow=>{reads++;await new Promise(r=>{release=r});if(allow())applied++},true,'test',30000);
 now+=30000;editing=true;timer();assert.equal(reads,0);editing=false;focused=new Element();timer();assert.equal(reads,0);focused=null;
 visibility='hidden';timer();assert.equal(reads,0);visibility='visible';online=false;timer();assert.equal(reads,0);online=true;
 timer();timer();assert.equal(reads,1,'overlapping reads');for(const f of handlers.get('input'))f();release();await settle();assert.equal(applied,0,'in-flight update must not overwrite an edit');
 now+=30000;timer();assert.equal(reads,2);release();await settle();assert.equal(applied,1);assert.equal(status,'synced');
 now+=30000;timer();assert.equal(reads,3);cleanup();release();await settle();assert.equal(applied,1,'unmounted response applied');assert.equal(timer,null);
 console.log('PASS: editing, focus, hidden tab, offline, overlap, in-flight interaction and unmount protections.');
}finally{Date.now=realNow;}

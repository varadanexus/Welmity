'use client';
import {useState} from 'react';
import {campusKey,invalid,labels,normalize,type Fields} from '../../lib/admin/outreach-fields';
import {mapped,parseFile} from './outreach-file';
type FileData=Awaited<ReturnType<typeof parseFile>>;
type Entry={line:number;fields:Fields;choice:string;error?:string;review?:boolean;id?:string;revision?:number;previous?:Fields;result?:string};
export default function Importer({call,done,lock}:{call:(input:Record<string,unknown>)=>Promise<unknown>;done:()=>void;lock:(v:boolean)=>void}){
 const [file,set]=useState<FileData>(),[items,show]=useState<Entry[]>([]),[message,say]=useState(''),[busy,wait]=useState(false),[finished,end]=useState(false);
 async function run(fn:()=>Promise<void>){if(busy)return;wait(true);lock(true);say('');try{await fn()}catch(e){say((e as Error).message)}finally{wait(false);lock(false)}}
 async function inspect(commit:boolean){
  if(!file)return;
  let data:Entry[]=items.map(r=>({...r}));
  if(!commit){
   const keys=file.map.filter(Boolean);if(!keys.includes('name')||!keys.includes('city')||new Set(keys).size!==keys.length)throw Error('Map hospital and city. Use each destination only once.');
   const seen=new Set<string>(),similar=new Set<string>();
   data=file.rows.map(({line,cells})=>{
    const fields=mapped(cells,file.map,file.epoch),key=campusKey(fields),family=normalize(fields.name||'')+'|'+normalize(fields.city||'');
    const error=invalid(fields)||(seen.has(key)?'Repeated campus in this file':'');
    const review=similar.has(family);if(!error){seen.add(key);similar.add(family)}
    return {line,fields,error,review,choice:'skip'};
   });
  }
  const eligible=data.filter(r=>!r.error&&(!commit||r.choice!=='skip'));
  let cursor=0;
  while(cursor<eligible.length){
   const batch=eligible.slice(cursor,cursor+20);const payload=()=>batch.map(({fields,id,revision,choice})=>({fields,id,revision,choice}));
   while(batch.length>1&&JSON.stringify(payload()).length>18500)batch.pop();
   say(`${commit?'Importing':'Checking'} ${cursor+1}–${cursor+batch.length} / ${eligible.length}`);
   try{
    const {results}=await call({op:commit?'import':'preview',rows:payload()}) as {results:Partial<Entry>[]};
    batch.forEach((r,i)=>{const review=r.review||results[i].review;Object.assign(r,results[i],{review});if(!commit)r.choice=r.error||review||r.id?'skip':'add'});
   }catch(e){if(!commit)throw e;for(const r of eligible.slice(cursor))r.error=`Not confirmed — preview again: ${(e as Error).message}`;break}
   cursor+=batch.length;
  }
  show(data);end(commit);say(commit?['Added','Updated','Unchanged','Skipped','Errors'].map(label=>`${label}: ${data.filter(r=>label==='Errors'?r.error:label==='Skipped'?!r.error&&r.choice==='skip':r.result===label).length}`).join(' · '):'Review every conflict. Updates keep existing stage, populated activity and missing values.');if(commit)done();
 }
 return <><p>Local preview · .xlsx / UTF-8 .csv · 4 MB · up to 500 campuses. No consent or verification is implied.</p>
 <fieldset disabled={busy}><input type="file" accept=".xlsx,.csv" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void run(async()=>{set(undefined);show([]);end(false);set(await parseFile(f))})}}/>
 {file&&<><h3>{file.sheet} · headers on row {file.header.line} · {file.rows.length} rows</h3>
 <details open={!items.length}><summary>Column mapping</summary><div className="op-grid">{file.header.cells.map((v,i)=>v&&<label key={i}>{v}<select value={file.map[i]} onChange={e=>{const map=file.map.slice();map[i]=e.target.value;set({...file,map});show([]);end(false)}}><option value="">Ignore</option>{Object.entries(labels).map(([k,title])=><option key={k} value={k}>{title}</option>)}</select></label>)}</div></details>
 <button onClick={()=>void run(()=>inspect(false))}>Validate & preview</button>{!!items.length&&!finished&&<button className="hd-primary" disabled={!items.some(r=>r.choice!=='skip')} onClick={()=>void run(()=>inspect(true))}>Import {items.filter(r=>r.choice!=='skip').length} reviewed rows</button>}</>}
 <p role="status">{message}</p>
 {items.map((r,i)=><div className="op-row" key={i}><span>#{r.line}</span><details><summary>{r.fields.name||'Missing hospital'} · {r.fields.city} {r.id&&` · WLM-PR-${r.id}`} {r.review&&' · Similar campus'}</summary>
 {Object.keys(r.fields).map(k=><p key={k}><b>{labels[k]}:</b> {r.previous?.[k]&&<del>{r.previous[k]} → </del>}{r.fields[k]}</p>)}</details>
 {r.error||r.result||(finished?'Skipped':<select value={r.choice} onChange={e=>show(items.map((row,j)=>i===j?{...row,choice:e.target.value}:row))}><option value="skip">Skip</option>{r.id?<option value="update">Update exact campus</option>:r.review?<option value="distinct">Confirmed distinct</option>:<option value="add">Add</option>}</select>)}</div>)}
 </fieldset></>;
}
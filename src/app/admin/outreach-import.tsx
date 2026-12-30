'use client';
import {useState} from 'react';
import {campusKey,campusMatch,invalid,labels,type Fields,type CampusMatch} from '../../lib/admin/outreach-fields';
import {mapped,parseFile} from './outreach-file';
type FileData=Awaited<ReturnType<typeof parseFile>>;
type Entry={line:number;fields:Fields;choice:string;error?:string;review?:boolean;id?:string;revision?:number;previous?:Fields;result?:string;matches?:CampusMatch[];local:CampusMatch[];retry?:boolean};
export default function Importer({call,done,lock}:{call:(input:Record<string,unknown>)=>Promise<unknown>;done:()=>void;lock:(v:boolean)=>void}){
 const [file,set]=useState<FileData>(),[items,show]=useState<Entry[]>([]),[message,say]=useState(''),[busy,wait]=useState(false),[finished,end]=useState(false);
 async function run(fn:()=>Promise<void>){if(busy)return;wait(true);lock(true);say('');try{await fn()}catch(e){say((e as Error).message)}finally{wait(false);lock(false)}}
 const [failedOnly,filter]=useState(false),failed=items.filter(r=>r.error).length;
 const ready=items.filter(r=>!r.result&&!r.error&&r.choice!=='skip');
 async function inspect(commit:boolean,retry=false){
  if(!file)return;
  let data:Entry[]=items.map(r=>({...r}));
  if(!commit&&retry){
   data=data.map(r=>r.error?{line:r.line,fields:r.fields,local:r.local,choice:'skip',retry:true,error:r.error.startsWith('Repeated campus')?r.error:invalid(r.fields)}:r);
  }else if(!commit){
   filter(false);
   const keys=file.map.filter(Boolean);if(!keys.includes('name')||!keys.includes('city')||new Set(keys).size!==keys.length)throw Error('Map hospital and city. Use each destination only once.');
   const seen=new Map<string,number>(),prior:Entry[]=[];
   data=file.rows.map(({line,cells})=>{
    const fields=mapped(cells,file.map,file.epoch),key=campusKey(fields);
    const error=invalid(fields)||(seen.has(key)?`Repeated campus from row ${seen.get(key)}`:'');
    const local:CampusMatch[]=[];
    if(!error)for(const earlier of prior){const hit=campusMatch(fields,earlier.fields);if(hit)local.push({...hit,line:earlier.line})}
    const entry={line,fields,error,local,choice:'skip'};
    if(!error){seen.set(key,line);prior.push(entry)}return entry;
   });
  }
  const eligible=data.filter(r=>!r.result&&!r.error&&(!retry||r.retry)&&(!commit||r.choice!=='skip'));
  let cursor=0;
  while(cursor<eligible.length){
   const batch=eligible.slice(cursor,cursor+20);const payload=()=>batch.map(({fields,id,revision,choice,matches})=>{
    const [action,target]=choice.split(':');
    return {fields,id,revision,choice:action,target,targetRevision:target===id?revision:matches?.find(m=>m.id===target)?.revision};
   });
   while(batch.length>1&&JSON.stringify(payload()).length>18500)batch.pop();
   say(`${commit?'Importing':'Checking'} ${cursor+1}–${cursor+batch.length} / ${eligible.length}`);
   try{
    const {results}=await call({op:commit?'import':'preview',rows:payload()}) as {results:Partial<Entry>[]};
    batch.forEach((r,i)=>{Object.assign(r,results[i]);r.review=r.local.some(m=>m.review)||!!r.review;if(!commit)r.choice=r.error||r.review||r.id?'skip':'add'});
   }catch(e){if(!commit)throw e;for(const r of eligible.slice(cursor))r.error=`Not confirmed — preview again: ${(e as Error).message}`;break}
   cursor+=batch.length;
  }
  if(commit)for(const r of data){if(!r.result&&!r.error)r.result='Skipped';r.retry=false}
  show(data);end(commit);filter(!commit&&retry);
  say(commit?`Total: ${data.length} · `+['Added','Updated','Linked','Unchanged','Skipped','Failed'].map(label=>`${label}: ${data.filter(r=>label==='Failed'?r.error:r.result===label).length}`).join(' · '):'Review matches. Linking records the source in history without changing campus details.');if(commit)done();
 }
 return <><p>Local preview · .xlsx / UTF-8 .csv · 4 MB · up to 500 campuses. No consent or verification is implied.</p>
 <fieldset disabled={busy}><input type="file" accept=".xlsx,.csv" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void run(async()=>{set(undefined);show([]);end(false);set(await parseFile(f))})}}/>
 {file&&<><h3>{file.sheet} · headers on row {file.header.line} · {file.rows.length} rows</h3>
 <details open={!items.length}><summary>Column mapping</summary><div className="op-grid">{file.header.cells.map((v,i)=>v&&<label key={i}>{v}<select value={file.map[i]} onChange={e=>{const map=file.map.slice();map[i]=e.target.value;set({...file,map});show([]);end(false)}}><option value="">Ignore</option>{Object.entries(labels).map(([k,title])=><option key={k} value={k}>{title}</option>)}</select></label>)}</div></details>
  <button onClick={()=>void run(()=>inspect(false))}>{finished?'Start new preview':'Validate & preview'}</button>
  {finished&&failed>0&&<button onClick={()=>void run(()=>inspect(false,true))}>Review {failed} failed rows for retry</button>}
  {!!items.length&&!finished&&<button className="hd-primary" disabled={!ready.length} onClick={()=>void run(()=>inspect(true))}>{items.some(r=>r.retry)?'Retry failed only':'Import'} · {ready.length} reviewed rows</button>}
  {!!items.length&&<label><input type="checkbox" checked={failedOnly} onChange={e=>filter(e.target.checked)}/> Failed rows only ({items.filter(r=>r.error||r.retry).length})</label>}</>}
 <p role="status">{message}</p>
  {items.map((r,i)=>failedOnly&&!r.error&&!r.retry?null:<div className="op-row" key={i}><span>#{r.line} {r.fields.lead}</span><details open={!!r.error||r.review&&!r.result}><summary>{r.fields.name||'Missing hospital'} · {r.fields.city} {r.id&&` · WLM-PR-${r.id}`} {r.review&&' · Similar campus'}</summary>
  {r.previous&&<p>Exact campus: {r.previous.name} · matches name, city and campus key</p>}
  {[...r.local,...(r.matches||[])].map((m,j)=><p key={j}><b>{m.line?`Row ${m.line}`:m.registered?'Registered hospital':m.id?`WLM-PR-${m.id}`:'Closed prospect'} · {m.name}</b> — {m.fields.map(k=>`${labels[k]}: ${r.fields[k]}`).join(' · ')} {m.review?'· Review':'· Shared area only'}</p>)}
 {Object.keys(r.fields).map(k=><p key={k}><b>{labels[k]}:</b> {r.previous?.[k]&&<del>{r.previous[k]} → </del>}{r.fields[k]}</p>)}</details>
  {r.error||r.result||<select aria-label={`Resolve row ${r.line}`} value={r.choice} onChange={e=>show(items.map((row,j)=>i===j?{...row,choice:e.target.value}:row))}><option value="skip">Skip</option>{r.id?<><option value="update">Update exact campus</option><option value={'link:'+r.id}>Link WLM-PR-{r.id}</option></>:<>{r.review?<option value="distinct">Confirmed distinct campus</option>:<option value="add">Add</option>}{r.matches?.filter(m=>m.id).map(m=><option key={m.id} value={'link:'+m.id}>Link WLM-PR-{m.id} · {m.name}</option>)}</>}</select>}</div>)}
 </fieldset></>;
}
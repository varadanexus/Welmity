'use client';
import {useState} from 'react';
import {links,profiles,stages,day,type Body,type Register} from '../../lib/admin/intelligence';
import type {Fields,Saved} from '../../lib/admin/search-model';
import {moduleHref} from './command-navigation';

export type Task=(op:string,args?:Body)=>Promise<void>;
const labels:Fields={source:'Source / observed landing URL',employee:'Assigned employee',destination:'WELMITY destination URL',anchor:'Anchor text',attributes:'Link attributes',verified:'Last verified',discovered:'Discovery date',discovery:'Discovery source',contact:'Business outreach contact',history:'Outreach log',followUp:'Follow-up',evidence:'Supporting evidence',observed:'Observation date',action:'Improvement action',keyword:'Keyword opportunity',prospects:'Backlink prospects',positioning:'Observed positioning',differentiation:'Differentiation opportunity'};
export default function Research({back,board,run,versions,params}:{back:boolean;board:Register;run:Task;versions:Saved[];params:Body}){
 const fields=back?links:profiles,statuses=back?stages:['Open','In progress','Done','Archived'];
 const [row,select]=useState<Saved>(),[data,set]=useState<Fields>({status:statuses[0]}),[chosen,pick]=useState<string[]>([]),[bulk,change]=useState<Fields>({}),[csv,text]=useState('');
 const can=(key:string)=>board.rights.includes(key),offset=Number(params.offset??0);
 const options:Record<string,string[]>={status:statuses,employee:board.people.map(p=>p.id),destination:board.paths};
 function field(k:string,d:Fields,update:(v:Fields)=>void,optional=false){
  const setValue=(v:string)=>update({...d,[k]:v});
  return <label key={k}>{labels[k]??k[0].toUpperCase()+k.slice(1)}{options[k]?<select value={d[k]??''} onChange={e=>setValue(e.target.value)}>{(optional||k!=='status')&&<option value="">—</option>}{[...new Set([...options[k],...(d[k]?[d[k]]:[])])].map(v=><option key={v} value={v}>{k==='employee'?board.people.find(p=>p.id===v)?.name??'Inactive':v}</option>)}</select>:<input type={['discovered','verified','observed','followUp'].includes(k)?'date':'text'} value={d[k]??''} maxLength={1200} onChange={e=>setValue(e.target.value)}/>}</label>;
 }
 return <><p>Private research · {board.total} matching · <b>{board.due} follow-ups due or overdue</b>. {back?'Prospects are not confirmed links. Verify eligibility, zero cost and permission before contacting. No automatic email.':'Public observations only. Active opportunities appear in Keywords and Content Intelligence for authorized staff.'}</p>
 <form className="ws-tools" onSubmit={e=>{e.preventDefault();void run('list',{...Object.fromEntries(new FormData(e.currentTarget)),offset:0})}}>
  <label>Search<input name="filter" defaultValue={String(params.filter??'')}/></label><label>Status<select name="status" defaultValue={String(params.status??'')}><option value="">All</option>{statuses.map(s=><option key={s}>{s}</option>)}</select></label>
  <label>Assigned to<select name="employee" defaultValue={String(params.employee??'')}><option value="">All</option>{board.people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button>Filter</button></form>
 {can('import')&&<details><summary>Import backlinks · UTF-8 CSV, 1–25 rows</summary><pre>{links.join(',')}</pre><p>Use employee UUID or leave blank. ISO dates. Single-line fields. Duplicate source and destination pairs reject the batch.</p><input aria-label="Upload backlink CSV" type="file" accept=".csv" onChange={async e=>{const f=e.target.files?.[0];if(f)text(f.size>75000?'Too large':await f.text())}}/><textarea aria-label="CSV preview" rows={4} value={csv} onChange={e=>text(e.target.value)}/><button disabled={!csv||csv.length>19000} onClick={()=>run('import',{csv})}>Import</button></details>}
 {can('export')&&<button onClick={()=>run('export')}>Export matching page · CSV</button>}
 {can('bulk')&&<details><summary>Bulk edit · {chosen.length} selected</summary><div className="ws-fields">{['employee','status','followUp'].map(k=>field(k,bulk,change,true))}</div><button disabled={!chosen.length||!Object.values(bulk).some(Boolean)} onClick={()=>run('bulk',{items:board.records.filter(r=>chosen.includes(r.id)).map(({id,version})=>({id,version,data:bulk}))})}>Apply nonblank fields</button></details>}
 <div className="ws-split"><article className="ws-list">{can('write')&&<button onClick={()=>{select(undefined);set({status:statuses[0]})}}>+ New record</button>}
 {board.records.map(r=><div className="ws-pick" key={r.id}>{can('bulk')&&<input type="checkbox" aria-label={'Select '+r.data.name} checked={chosen.includes(r.id)} onChange={e=>pick(e.target.checked?[...chosen,r.id]:chosen.filter(x=>x!==r.id))}/>}
 <button aria-pressed={row?.id===r.id} onClick={()=>{select(r);set(r.data)}}>{r.data.name}<small>{r.data.domain} · {r.data.status}</small>{r.data.followUp&&r.data.followUp<=day()&&!['Done','Archived','Rejected'].includes(r.data.status)&&<strong>Due {r.data.followUp}</strong>}</button></div>)}
 <button disabled={!offset} onClick={()=>run('list',{offset:offset-25})}>Previous</button><button disabled={offset+25>=board.total} onClick={()=>run('list',{offset:offset+25})}>Next</button></article>
 <article><h2>{row?.data.name??'Record details'}</h2><p>{row?.data.domain} {row&&' · Revision '+row.version}</p>
 <fieldset disabled={!can('write')}><div className="ws-fields">{fields.map(k=>field(k,data,set))}</div>{can('write')&&<button onClick={()=>run('write',{data,id:row?.id??'',version:row?.version??0})}>Save revision</button>}</fieldset>
 {board.compose&&<p><a href={moduleHref('email-compose')} target="_blank" rel="noreferrer">Open EMS Compose ↗</a> · Review manually, then record the outcome here.</p>}
 {row&&<button onClick={()=>run('history',{id:row.id})}>Show revision history</button>}{versions.filter(v=>v.id===row?.id).map(v=><details key={v.version}><summary>{v.changed} · v{v.version}</summary><pre>{JSON.stringify(v.data,null,2)}</pre></details>)}</article></div></>;
}
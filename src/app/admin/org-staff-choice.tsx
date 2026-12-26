'use client';
import {useEffect,useId,useState} from 'react';
import {request,txt} from './org-model';
import type {OrgRow} from '../../lib/admin/organization';

export default function StaffChoice({set}:{set:(id:string,label:string)=>void}){
 const id=useId(),[query,type]=useState(''),[open,show]=useState(false),[active,move]=useState(0);
 const [result,load]=useState<{q:string;rows:OrgRow[];error?:boolean}|null>(null);
 const q=query.trim(),rows=open&&result?.q===q?result.rows:[];
 useEffect(()=>{if(!open||q.length<2)return;const ac=new AbortController();const timer=setTimeout(()=>{request({op:'people',search:q},ac.signal).then(v=>{if(!ac.signal.aborted)load({q,rows:v.rows??[]})}).catch(()=>{if(!ac.signal.aborted)load({q,rows:[],error:true})})},220);return()=>{ac.abort();clearTimeout(timer)}},[open,q]);
 function choose(r:OrgRow){set(r.id,txt(r.label));type(txt(r.label));show(false);load(null)}
 return <div className="ox-staff"><label htmlFor={id}>Staff member *</label><input id={id} role="combobox" required autoComplete="off" aria-expanded={open} aria-autocomplete="list" aria-controls={id+'-list'} aria-activedescendant={rows[active]?id+active:undefined} placeholder="Search active internal staff by name" maxLength={160} value={query} onFocus={()=>show(true)} onBlur={()=>show(false)} onChange={e=>{type(e.target.value);set('','');load(null);move(0);show(true)}} onKeyDown={e=>{if(e.key==='Escape'&&open){e.preventDefault();e.stopPropagation();show(false)}else if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();show(true);move(n=>Math.max(0,Math.min(rows.length-1,n+(e.key==='ArrowDown'?1:-1))))}else if(e.key==='Enter'&&open){e.preventDefault();if(rows[active])choose(rows[active])}}}/><div hidden={!open} className="ox-staff-options"><div id={id+'-list'} role="listbox" aria-label="Eligible staff">{rows.map((r,i)=><div key={r.id} id={id+i} role="option" aria-selected={i===active} ref={el=>{if(el&&active===i)el.scrollIntoView({block:'nearest'})}} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(r)}><b>{txt(r.label)}</b></div>)}</div>{!rows.length&&<small role="status">{q.length<2?'Enter at least two characters.':result?.q!==q?'Searching…':result.error?'Search unavailable.':'No eligible staff match.'}</small>}</div></div>
}
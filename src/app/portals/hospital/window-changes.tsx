'use client';
import {actions,blank,weekdays,modes,type WindowChange} from '@/lib/schedule-request';
import type {Row} from './navigation';
export function WindowChanges({rows,card,change}:{rows:WindowChange[];card:Row;change:(v:WindowChange[])=>void}){
 const list:Row[]=card.windows||[];
 return <><p>Replace supersedes the selected window from the proposed start. Discontinue stops it from that date. Times are local, with no overnight spans.</p>
 {rows.map((w,i)=>{
  const update=(patch:Partial<WindowChange>)=>change(rows.map((old,n)=>n===i?{...old,...patch}:old));
  const field=(k:keyof Omit<WindowChange,'days'>,title:string,type='text')=><label>{title}<input type={type} value={w[k]} maxLength={k==='notes'?500:k==='exceptions'?240:80} onChange={e=>update({[k]:e.target.value})}/></label>;
  return <div className="wf-card" key={i}><strong>Window {i+1}</strong> {rows.length>1&&<button onClick={()=>change(rows.filter((_,n)=>i!==n))}>Remove change</button>}
   <div className="wf-grid"><label>Change<select value={w.action} onChange={e=>update({...blank(card.branch_zone),action:e.target.value,target:e.target.value==='Add'?'':w.target,notes:w.notes})}>{actions.map(x=><option key={x} disabled={x!=='Add'&&!list.length}>{x}</option>)}</select></label>
   {w.action!=='Add'&&<label>Existing window<select value={w.target} onChange={e=>{
    const old=list.find(x=>x.key===e.target.value);
    update(!old||w.action==='Discontinue'?{target:e.target.value}:{target:old.key,days:[old.day],start:old.start_time,end:old.end_time,mode:old.mode,duration:String(old.duration_minutes),zone:old.zone,until:old.expires_on});
   }}><option value="">Select window</option>{list.map(x=><option value={x.key} key={x.key}>{x.day} {x.start_time}–{x.end_time} {x.zone} · {x.mode} · {x.starts_on} – {x.expires_on}</option>)}</select></label>}
   {field('from','Effective from','date')}{w.action!=='Discontinue'&&<>{field('until','Effective through','date')}
   <div className="wf-wide">Recurring weekdays<div className="wf-actions" style={{justifyContent:'start'}}>{weekdays.map(d=><label key={d}><input type="checkbox" checked={w.days.includes(d)} onChange={e=>update({days:e.target.checked?[...w.days,d]:w.days.filter(v=>v!==d)})}/>{d}</label>)}</div></div>
   {field('start','Start','time')}{field('end','End','time')}{field('zone','IANA time zone')}
   <label>Consultation mode<select value={w.mode} onChange={e=>update({mode:e.target.value})}><option value="">Select mode</option>{modes.map(m=><option key={m}>{m}</option>)}</select></label>
   {field('duration','Duration in minutes','number')}{field('exceptions','Exclude dates · YYYY-MM-DD, separated by commas')}</>}
   {field('notes','Additional notes')}</div></div>;
 })}
 {rows.length<8&&<button onClick={()=>change([...rows,blank(card.branch_zone)])}>+ Add another change</button>}</>;
}
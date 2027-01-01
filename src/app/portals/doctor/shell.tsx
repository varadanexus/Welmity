'use client';
import {useEffect,useState,type ReactNode} from 'react';
import Glyph from '@/app/admin/command-icons';
import {Modal,initials} from '@/components/portal/ui';
import {destination,destinations,hospitalPage,type DoctorSession,type Navigate,type PageId} from '@/lib/doctor-portal';

const pref='welmity.sidebar.Doctor Connect';
const icons:Record<PageId,string>={home:'command',appointments:'leads',patients:'patients',prescriptions:'governance',schedule:'schedules',affiliations:'hospitals',profile:'doctors',notifications:'alerts',settings:'settings'};
export default function Shell({data,go,logout,children}:{data:DoctorSession;go:Navigate;logout:()=>Promise<void>;children:ReactNode}){
 const [compact,set]=useState(false),[panel,show]=useState(''),[query,search]=useState(''),[open,expand]=useState(false);
 const pages=destinations.filter(d=>data.pages.includes(d.id));
 const active=destination(data.page),more=pages.filter(d=>destinations.indexOf(d)>=4);
 const role=data.designation||(data.mode==='applicant'?'Applicant':'Doctor');
 useEffect(()=>{try{set(localStorage.getItem(pref)==='compact')}catch{}},[]);
 useEffect(()=>{show('');search('');expand(false);window.scrollTo(0,0)},[data.page]);
 function toggle(){set(!compact);try{localStorage.setItem(pref,compact?'expanded':'compact')}catch{}}
 function visit(id:PageId){show('');search('');expand(false);go(id)}
 function item(d:typeof destinations[number],short=false){
  const text=short&&d.id==='patients'?'Patients':short&&d.id==='prescriptions'?'Rx':d.label;
  return <button type="button" key={d.id} title={d.label} aria-label={d.label} aria-current={d.id===data.page?'page':undefined} onClick={()=>visit(d.id)}><Glyph name={icons[d.id]}/><span>{text}</span></button>;
 }
 const matches=pages.filter(p=>p.label.toLowerCase().includes(query.trim().toLowerCase()));
 const finder=<input aria-label="Find a page" type="search" placeholder="Search pages" maxLength={60} value={query} onFocus={()=>expand(true)} onClick={()=>expand(true)} onChange={e=>{search(e.target.value);expand(true)}}/>;
 const results=matches.length?matches.map(d=>item(d)):<p role="status">No matching pages.</p>;
 const identity=<><span className="dc-initials">{initials(data.name)}</span><span className="dc-who"><strong>{data.name}</strong><small>{role}</small></span></>;
 return <div className="dc" lang="en" dir="ltr" data-mini={compact}>
  <header className="dc-top">
   <button className="dc-desktop" aria-label="Toggle navigation" aria-expanded={!compact} onClick={toggle}><Glyph name="menu" size={23}/></button>
   <button className="dc-brand" onClick={()=>visit('home')}><img src="/brand/Welmity_Logo_Admin_HiRes.png" alt="WELMITY"/><span>Doctor Connect</span></button>
   <form className="dc-find dc-desktop" role="search" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))expand(false)}}
    onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.currentTarget.querySelector('input')?.focus();expand(false)}}}
    onSubmit={e=>{e.preventDefault();if(open&&matches.length)visit(matches[0].id)}}>
    <Glyph name="search"/>{finder}{open&&!panel&&<div className="dc-menu" onMouseDown={e=>e.preventDefault()}>{results}</div>}
   </form>
   {data.pages.includes('notifications')&&<button className="dc-bell" aria-label="Notifications" onClick={()=>visit('notifications')}><Glyph name="alerts" size={22}/></button>}
   <button className="dc-user" aria-label={`Profile and account: ${data.name}, ${role}`} aria-haspopup="dialog" onClick={()=>show('My account')}>{identity}<Glyph name="chevron" size={16}/></button>
  </header>
  <div className="dc-body">
   <nav className="dc-rail" aria-label="Doctor Connect">{pages.map(d=>item(d))}</nav>
   <main>
    <div className="dc-row"><h1><Glyph name={icons[data.page]} size={26}/>{active.label}</h1>{data.mode==='test'&&<b className="dc-test">TEST · Read only</b>}</div>
    {hospitalPage(data.page)&&data.scopes.length>0&&<select aria-label="Hospital affiliation" value={data.workspace||''} onChange={e=>go(data.page,e.target.value)}>
     <option value="">All hospital affiliations</option>{data.scopes.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select>}{children}
   </main>
  </div>
  <nav className="dc-tabs" aria-label="Quick navigation">{pages.filter(d=>destinations.indexOf(d)<4).map(d=>item(d,true))}
   <button aria-expanded={panel==='More'} data-active={more.includes(active)} onClick={()=>show('More')}><Glyph name="menu"/>More</button>
  </nav>
  {panel&&<Modal title={panel} close={()=>{show('');expand(false);search('')}}><div className="dc-menu">
   {panel==='My account'?<><div className="dc-identity">{identity}</div>
    {pages.filter(p=>p.id==='profile'||p.id==='settings').map(d=>item(d))}
    <a href="/contact"><Glyph name="help"/>Help &amp; support</a><button onClick={()=>void logout()}><Glyph name="logout"/>Sign out</button></>:
    panel==='More'?<>{more.map(d=>item(d))}<button onClick={()=>{search('');show('Find a page')}}><Glyph name="search"/>Find a page</button></>:<>{finder}{results}</>}
  </div></Modal>}
 </div>;
}
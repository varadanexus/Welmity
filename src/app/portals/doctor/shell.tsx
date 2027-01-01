'use client';
import {useEffect,useState,type ReactNode} from 'react';
import {Icon,Modal,initials} from '@/components/portal/ui';
import {destination,destinations,hospitalPage,type DoctorSession,type Navigate,type PageId} from '@/lib/doctor-portal';

const pref='welmity.sidebar.Doctor Connect';
export default function Shell({data,go,logout,children}:{data:DoctorSession;go:Navigate;logout:()=>Promise<void>;children:ReactNode}){
 const [compact,set]=useState(false),[panel,show]=useState(''),[query,search]=useState('');
 const pages=destinations.filter(d=>data.pages.includes(d.id));
 const active=destination(data.page),more=pages.filter(d=>destinations.indexOf(d)>=4);
 useEffect(()=>{try{set(localStorage.getItem(pref)==='compact')}catch{}},[]);
 useEffect(()=>{show('');search('');window.scrollTo(0,0)},[data.page]);
 function toggle(){set(!compact);try{localStorage.setItem(pref,compact?'expanded':'compact')}catch{}}
 function visit(id:PageId){show('');go(id)}
 function item(d:typeof destinations[number],short=false){
  const text=short&&d.id==='patients'?'Patients':short&&d.id==='prescriptions'?'Rx':d.label;
  return <button key={d.id} title={d.label} aria-label={d.label} aria-current={d.id===data.page?'page':undefined} onClick={()=>visit(d.id)}><Icon name={d.icon}/><span>{text}</span></button>;
 }
 const matches=pages.filter(p=>p.label.toLowerCase().includes(query.trim().toLowerCase()));
 return <div className="dc" lang="en" dir="ltr" data-mini={compact}>
  <header className="dc-top">
   <button className="dc-desktop" aria-label="Toggle navigation" aria-expanded={!compact} onClick={toggle}><Icon name="menu"/></button>
   <button className="dc-brand" onClick={()=>visit('home')}><img src="/brand/Welmity_Logo_Admin_HiRes.png" alt="WELMITY"/><small>Doctor Connect</small></button>
   <button className="dc-desktop" aria-label="Find page" onClick={()=>show('Find a page')}><Icon name="search"/></button>
   <button aria-label="Notifications" onClick={()=>visit('notifications')}><Icon name="bell"/></button>
   <button aria-label="Profile and account" onClick={()=>show('My account')}><span className="dc-initials">{initials(data.name)}</span></button>
  </header>
  <div className="dc-body">
   <nav className="dc-rail" aria-label="Doctor Connect">{pages.map(d=>item(d))}</nav>
   <main><div className="dc-row"><h1>{active.label}</h1>{data.mode==='test'&&<b className="dc-test">TEST · Read only</b>}</div>
    {hospitalPage(data.page)&&data.scopes.length>0&&<select aria-label="Hospital affiliation" value={data.workspace||''} onChange={e=>go(data.page,e.target.value)}>
     <option value="">All hospital affiliations</option>{data.scopes.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select>}{children}
   </main>
  </div>
  <nav className="dc-tabs" aria-label="Quick navigation">{pages.filter(d=>destinations.indexOf(d)<4).map(d=>item(d,true))}
   <button aria-expanded={panel==='More'} data-active={more.includes(active)} onClick={()=>show('More')}><Icon name="menu"/>More</button>
  </nav>
  {panel&&<Modal title={panel} close={()=>show('')}><div className="dc-menu">
   {panel==='My account'?<><strong>{data.name}</strong><p>{data.designation||data.mode}</p>
    {pages.filter(p=>p.id==='profile'||p.id==='settings').map(d=>item(d))}
    <a href="/contact">Help &amp; support</a><button onClick={()=>void logout()}>Sign out</button></>:
    <>{panel==='More'?<>{more.map(d=>item(d))}<button onClick={()=>show('Find a page')}><Icon name="search"/>Find a page</button></>:
     <><input aria-label="Find a page" type="search" placeholder="Find a page" maxLength={60} value={query} onChange={e=>search(e.target.value)}/>{matches.map(d=>item(d))}{!matches.length&&<p>No matching pages.</p>}</>}</>}
  </div></Modal>}
 </div>;
}
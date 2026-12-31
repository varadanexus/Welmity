'use client';
import {useState,useEffect,type ReactNode} from 'react';
import {Icon,initials,Modal} from './ui';
import './portal.css';
export type Entry={id:string;title:string;page:string;reason?:string};
export type Section={name:string;number:string;icon:string;items:Entry[]};
type Props={product:string;sections:Section[];active:string;go:(id:string)=>void;selector:ReactNode;user:string;role:string;actions:ReactNode;support:ReactNode;records:(term:string)=>ReactNode;alerts?:number;children:ReactNode};
export default function Shell({product,sections,active,go,selector,user,role,actions,support,records,alerts,children}:Props){
 const section=sections.find(s=>s.items.some(i=>i.id===active))||sections[0];
 const [compact,set]=useState(false),[panel,show]=useState(''),[query,search]=useState(''),[open,expand]=useState([section.name]);
 const pref='welmity.sidebar.'+product;
 useEffect(()=>{try{set(localStorage.getItem(pref)==='compact')}catch{}},[pref]);
 useEffect(()=>{expand(o=>o.includes(section.name)?o:[...o,section.name]);show('')},[section.name,active]);
 function collapse(next:boolean){set(next);try{localStorage.setItem(pref,next?'compact':'expanded')}catch{}}
 function visit(id:string){show('');go(id)}
 const nav=(mini:boolean)=><nav aria-label={product}>{sections.map(s=>{
  const on=open.includes(s.name);
  return <div key={s.name}><button title={s.name} aria-label={s.name} aria-expanded={!mini&&on} data-active={s===section} onClick={()=>{if(mini)collapse(false);expand(mini||!on?[...new Set([...open,s.name])]:open.filter(k=>k!==s.name))}}><Icon name={s.icon}/>{!mini&&<><small>{s.number}</small>{s.name}<Icon name="down"/></>}</button>
  {!mini&&on&&<div className="ep-links">{s.items.map(i=>i.reason?<div key={i.id}>{i.title}<small>{i.reason}</small></div>:<button key={i.id} aria-current={active===i.id?'page':undefined} onClick={()=>visit(i.id)}>{i.title}</button>)}</div>}</div>
 })}</nav>;
 const matches=sections.flatMap(s=>s.items).filter(i=>!i.reason&&i.title.toLowerCase().includes(query.trim().toLowerCase()));
 return <div className="ep" data-compact={compact} lang="en" dir="ltr">
  <a className="ep-skip" href="#ep-main">Skip to content</a>
  <aside className="ep-rail"><a href="/" className="ep-brand" aria-label="WELMITY website">{compact?'W':<><img src="/brand/Welmity_Logo_Horizontal.webp" alt="WELMITY"/>{product}</>}</a>{nav(compact)}<a href="/" title="Public website"><Icon name="arrow"/>{!compact&&'WELMITY website'}</a></aside>
  <div className="ep-work"><header className="ep-top">
   <button className="ep-desktop" aria-label={compact?'Expand navigation':'Collapse navigation'} onClick={()=>collapse(!compact)}><Icon name="menu"/></button>
   <button className="ep-mobile" aria-label="Open navigation" onClick={()=>show('Navigation')}><Icon name="menu"/></button>
   <div className="ep-selector">{selector}</div>
   <button aria-label="Search pages and records" onClick={()=>{search('');show('Search')}}><Icon name="search"/><span className="ep-wide">Search</span></button>
   <button aria-label="Notifications" onClick={()=>visit('notifications')}><Icon name="bell"/>{!!alerts&&<b>{alerts}</b>}</button>
   <button aria-label="Help and support" onClick={()=>show('Help & support')}><Icon name="help"/></button>
   <button aria-label={`Account · ${user}`} onClick={()=>show('Account')}><span className="ep-avatar">{initials(user)}</span><span className="ep-wide">{user}<small>{role}</small></span><Icon name="down"/></button>
  </header>
  <main id="ep-main" tabIndex={-1}><small className="ep-path">{product} &nbsp; / &nbsp; {section.name}</small><h1>{section.items.find(i=>i.id===active)?.title}</h1>{children}</main></div>
  {panel&&<Modal title={panel} close={()=>show('')} drawer={panel==='Navigation'}>
   {panel==='Navigation'?<div className="ep-mobile-nav"><a href="/" className="ep-brand"><img src="/brand/Welmity_Logo_Horizontal.webp" alt="WELMITY"/>{product}</a>{nav(false)}</div>:panel==='Account'?<div className="ep-stack" onClick={e=>{if((e.target as Element).closest('button,a'))show('')}}><strong>{user}</strong><small>{role}</small>{actions}</div>:panel==='Search'?<div className="ep-stack"><input autoFocus aria-label="Find a page or record" placeholder="Search pages, locations and requests" type="search" maxLength={100} value={query} onChange={e=>search(e.target.value)}/><div onClick={e=>{if((e.target as Element).closest('button'))show('')}}>{records(query.trim())}</div><h3>Authorized pages</h3>{!matches.length&&<p>No matching pages</p>}{matches.map(i=><button key={i.id} onClick={()=>visit(i.id)}>{i.title}</button>)}</div>:<div className="ep-stack" onClick={()=>show('')}>{support}<a href="/contact">Contact WELMITY</a><a href="/">Visit public website</a></div>}
  </Modal>}
 </div>;
}
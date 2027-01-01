'use client';
import {useState,useEffect,type ReactNode} from 'react';
import {Icon,initials,Modal} from './ui';
import './portal.css';
import CommandIcon from '@/app/admin/command-icons';
import './masthead.css';
export type Entry={id:string;title:string;page:string;reason?:string};
export type Section={name:string;number:string;icon:string;items:Entry[]};
type Props={product:string;sections:Section[];active:string;go:(id:string)=>void;selector:ReactNode;user:string;role:string;actions:ReactNode;support:ReactNode;records:(term:string)=>ReactNode;alerts?:number;children:ReactNode};
export default function Shell({product,sections,active,go,selector,user,role,actions,support,records,alerts,children}:Props){
 const section=sections.find(s=>s.items.some(i=>i.id===active))||sections[0];
 const [compact,set]=useState(false),[panel,show]=useState(''),[query,search]=useState(''),[open,expand]=useState([section.name]);
 const pref='welmity.sidebar.'+product;
 useEffect(()=>{try{
  set(localStorage.getItem(pref)==='compact');
  const saved:unknown=JSON.parse(localStorage.getItem(pref+'.groups')||'[]');
  if(Array.isArray(saved))expand(sections.filter(s=>saved.includes(s.name)).map(s=>s.name));
 }catch{}},[pref]);
 useEffect(()=>{expand(o=>o.includes(section.name)?o:[...o,section.name]);show('')},[section.name,active]);
 function collapse(next:boolean){set(next);try{localStorage.setItem(pref,next?'compact':'expanded')}catch{}}
 function visit(id:string){if(sections.some(s=>s.items.some(i=>i.id===id&&i.reason)))return;show('');go(id)}
 function toggle(name:string,mini:boolean){
  if(mini)collapse(false);
  const next=mini||!open.includes(name)?[...new Set([...open,name])]:open.filter(k=>k!==name);
  expand(next);
  try{localStorage.setItem(pref+'.groups',JSON.stringify(next))}catch{}
 }
 const shortcuts=(mini:boolean)=><div className="ep-shortcuts">
  {sections.some(s=>s.items.some(i=>i.id==='account'&&!i.reason))&&<button title="Account" aria-label="Account" onClick={()=>visit('account')}><Icon name="account"/>{!mini&&'Account'}</button>}
  <a href="/" aria-label="WELMITY website" title="WELMITY website"><Icon name="arrow"/>{!mini&&'WELMITY website'}</a>
 </div>;
  const nav=(mini:boolean)=><nav aria-label={`${product} navigation`}>{sections.map(s=>{
  const on=open.includes(s.name);
   return <div key={s.name}><button className="ep-section-toggle" title={mini?s.name:undefined} aria-label={s.name} aria-expanded={!mini&&on} data-active={s===section} onClick={()=>toggle(s.name,mini)}><Icon name={s.icon}/>{!mini&&<><span>{s.name}</span><Icon name="down"/></>}</button>
   {!mini&&on&&<div className="ep-links">{s.items.map(i=>i.reason?
    <details key={i.id}><summary title={i.reason} aria-label={`${i.title}. ${i.reason}`}><span>{i.title}</span>{i.reason.startsWith('Coming soon')?<small>Coming soon</small>:<Icon name="lock"/>}</summary><small>{i.reason}</small></details>:
    <button key={i.id} aria-current={active===i.id?'page':undefined} onClick={()=>visit(i.id)}>{i.title}</button>)}</div>}</div>
 })}</nav>;
  const doctor=product==='Doctor Connect';
  const matches=sections.flatMap(s=>s.items).filter(i=>(!doctor||!i.reason)&&i.title.toLowerCase().includes(query.trim().toLowerCase()));
 return <div className="ep" data-compact={compact} lang="en" dir="ltr">
  <a className="ep-skip" href="#ep-main">Skip to content</a>
  <aside className="ep-rail"><strong title={product}>{compact?initials(product):product}</strong>{nav(compact)}{shortcuts(compact)}</aside>
  <div className="ep-work"><header className="ep-top">
   <div className="wc-header-brand"><button className="wc-icon-button ep-desktop" aria-expanded={!compact} aria-label={compact?'Expand navigation':'Collapse navigation'} onClick={()=>collapse(!compact)}><CommandIcon name="menu"/></button>
   <button className="wc-icon-button ep-mobile" aria-label="Open navigation" onClick={()=>show('Navigation')}><CommandIcon name="menu"/></button>
   <a className="wc-brand" href="/"><img src="/brand/Welmity_Logo_Admin_HiRes.png" alt="WELMITY" width={1598} height={424}/></a></div>
   <div className="wc-search" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)&&panel==='Find')show('')}}><form onSubmit={e=>{e.preventDefault();if(matches.length)visit(matches[0].id)}}><CommandIcon name="search" size={18}/><input type="search" maxLength={100} aria-label="Search authorized pages and records" placeholder={doctor?'Search authorized pages…':'Search pages, locations and requests…'} value={query} onFocus={()=>show('Find')} onChange={e=>{search(e.target.value);show('Find')}} onKeyDown={e=>{if(e.key==='Escape')show('')}}/></form>
   {panel==='Find'&&<div className="ep-pop" onClick={()=>show('')}>{records(query.trim())}<small>AUTHORIZED NAVIGATION</small>{matches.map(i=>i.reason?<div key={i.id} className="ep-search-disabled" title={i.reason}><Icon name={i.reason.startsWith('Coming soon')?'info':'lock'}/><strong>{i.title}</strong><small>{i.reason.startsWith('Coming soon')?'Coming soon':'Restricted'}</small></div>:<button key={i.id} onClick={()=>visit(i.id)}>{i.title}</button>)}{!matches.length&&<p>No matching pages</p>}</div>}</div>
   <div className="ep-selector">{selector}</div>
   <div className="wc-header-tools"><button className="wc-icon-button" aria-label="Help and support" onClick={()=>show('Help & support')}><CommandIcon name="help"/></button>
   <button className="wc-icon-button" aria-label="Notifications" onClick={()=>visit('notifications')}><CommandIcon name="alerts"/>{!!alerts&&<b>{alerts}</b>}</button>
   <div className="wc-profile-wrap" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)&&panel==='Account')show('')}} onKeyDown={e=>{if(e.key==='Escape')show('')}}><button className="wc-profile" aria-expanded={panel==='Account'} aria-label={`Account · ${user}`} onClick={()=>show(panel==='Account'?'':'Account')}><span className="wc-avatar">{initials(user)}</span><span className="wc-profile-text"><strong>{user}</strong><small>{role}</small></span><CommandIcon name="chevron" size={14}/></button>
   {panel==='Account'&&<div className="ep-pop" onClick={e=>{if((e.target as Element).closest('button,a'))show('')}}><strong>{user}</strong><small>{role}</small>{actions}</div>}</div></div>
  </header>
  <main id="ep-main" tabIndex={-1}><small className="ep-path">{product} &nbsp; / &nbsp; {section.name}</small><h1>{section.items.find(i=>i.id===active)?.title}</h1>{children}</main></div>
  {(panel==='Navigation'||panel==='Help & support')&&<Modal title={panel} close={()=>show('')} drawer={panel==='Navigation'}>
   {panel==='Navigation'?<div className="ep-mobile-nav"><strong>{product}</strong>{nav(false)}{shortcuts(false)}</div>:<div className="ep-stack" onClick={()=>show('')}>{support}<a href="/contact">Contact WELMITY</a><a href="/">Visit public website</a></div>}</Modal>}
 </div>;
}
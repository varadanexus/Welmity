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
 useEffect(()=>{try{set(localStorage.getItem(pref)==='compact')}catch{}},[pref]);
 useEffect(()=>{expand(o=>o.includes(section.name)?o:[...o,section.name]);show('')},[section.name,active]);
 function collapse(next:boolean){set(next);try{localStorage.setItem(pref,next?'compact':'expanded')}catch{}}
 function visit(id:string){show('');go(id)}
  const nav=(mini:boolean)=><nav aria-label={`${product} navigation`}>{sections.map(s=>{
  const on=open.includes(s.name);
   return <div key={s.name}><button className="ep-section-toggle" title={mini?s.name:undefined} aria-label={s.name} aria-expanded={!mini&&on} data-active={s===section} onClick={()=>{if(mini)collapse(false);expand(mini||!on?[...new Set([...open,s.name])]:open.filter(k=>k!==s.name))}}><Icon name={s.icon}/>{!mini&&<><span>{s.name}</span><Icon name="down"/></>}</button>
   {!mini&&on&&<div className="ep-links">{s.items.map(i=>i.reason?<div className="ep-link-unavailable" key={i.id} title={i.reason} aria-label={`${i.title}. ${i.reason}`}><Icon name={i.reason.startsWith('Coming soon')?'info':'lock'}/><span>{i.title}</span><small>{i.reason.startsWith('Coming soon')?'Coming soon':'Restricted'}</small></div>:<button key={i.id} aria-current={active===i.id?'page':undefined} onClick={()=>visit(i.id)}>{i.title}</button>)}</div>}</div>
 })}</nav>;
  const matches=sections.flatMap(s=>s.items).filter(i=>i.title.toLowerCase().includes(query.trim().toLowerCase()));
 return <div className="ep" data-compact={compact} lang="en" dir="ltr">
  <a className="ep-skip" href="#ep-main">Skip to content</a>
  <aside className="ep-rail"><strong>{compact?initials(product):product}</strong>{nav(compact)}<a href="/" title="Public website"><Icon name="arrow"/>{!compact&&'WELMITY website'}</a></aside>
  <div className="ep-work"><header className="ep-top">
   <div className="wc-header-brand"><button className="wc-icon-button ep-desktop" aria-expanded={!compact} aria-label={compact?'Expand navigation':'Collapse navigation'} onClick={()=>collapse(!compact)}><CommandIcon name="menu"/></button>
   <button className="wc-icon-button ep-mobile" aria-label="Open navigation" onClick={()=>show('Navigation')}><CommandIcon name="menu"/></button>
   <a className="wc-brand" href="/"><img src="/brand/Welmity_Logo_Admin_HiRes.png" alt="WELMITY" width={1598} height={424}/></a></div>
   <div className="wc-search" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)&&panel==='Find')show('')}}><form onSubmit={e=>{e.preventDefault();if(matches.length)visit(matches[0].id)}}><CommandIcon name="search" size={18}/><input type="search" maxLength={100} aria-label="Search authorized pages and records" placeholder="Search pages, locations and requests…" value={query} onFocus={()=>show('Find')} onChange={e=>{search(e.target.value);show('Find')}} onKeyDown={e=>{if(e.key==='Escape')show('')}}/></form>
   {panel==='Find'&&<div className="ep-pop" onClick={()=>show('')}>{records(query.trim())}<small>AUTHORIZED NAVIGATION</small>{matches.map(i=>i.reason?<div key={i.id} className="ep-search-disabled" title={i.reason}><Icon name={i.reason.startsWith('Coming soon')?'info':'lock'}/><strong>{i.title}</strong><small>{i.reason.startsWith('Coming soon')?'Coming soon':'Restricted'}</small></div>:<button key={i.id} onClick={()=>visit(i.id)}>{i.title}</button>)}{!matches.length&&<p>No matching pages</p>}</div>}</div>
   <div className="ep-selector">{selector}</div>
   <div className="wc-header-tools"><button className="wc-icon-button" aria-label="Help and support" onClick={()=>show('Help & support')}><CommandIcon name="help"/></button>
   <button className="wc-icon-button" aria-label="Notifications" onClick={()=>visit('notifications')}><CommandIcon name="alerts"/>{!!alerts&&<b>{alerts}</b>}</button>
   <div className="wc-profile-wrap" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)&&panel==='Account')show('')}} onKeyDown={e=>{if(e.key==='Escape')show('')}}><button className="wc-profile" aria-expanded={panel==='Account'} aria-label={`Account · ${user}`} onClick={()=>show(panel==='Account'?'':'Account')}><span className="wc-avatar">{initials(user)}</span><span className="wc-profile-text"><strong>{user}</strong><small>{role}</small></span><CommandIcon name="chevron" size={14}/></button>
   {panel==='Account'&&<div className="ep-pop" onClick={e=>{if((e.target as Element).closest('button,a'))show('')}}><strong>{user}</strong><small>{role}</small>{actions}</div>}</div></div>
  </header>
  <main id="ep-main" tabIndex={-1}><small className="ep-path">{product} &nbsp; / &nbsp; {section.name}</small><h1>{section.items.find(i=>i.id===active)?.title}</h1>{children}</main></div>
  {(panel==='Navigation'||panel==='Help & support')&&<Modal title={panel} close={()=>show('')} drawer={panel==='Navigation'}>
   {panel==='Navigation'?<div className="ep-mobile-nav"><a href="/" className="ep-brand">{product}</a>{nav(false)}</div>:<div className="ep-stack" onClick={()=>show('')}>{support}<a href="/contact">Contact WELMITY</a><a href="/">Visit public website</a></div>}</Modal>}
 </div>;
}
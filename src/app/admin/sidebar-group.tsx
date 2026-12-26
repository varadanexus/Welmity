'use client';
import {useEffect,useId,useState,type ReactNode} from 'react';
import Icon from './command-icons';

export default function SidebarGroup({user,workspace,name,active,rail,children}:{user?:string;workspace:string;name:string;active:string;rail:boolean;children:ReactNode}){
 const id=useId(), key=user?`welmity:sidebar:v1:${encodeURIComponent(user)}:${encodeURIComponent(workspace)}:${encodeURIComponent(name)}`:'';
 const [closed,setClosed]=useState(false),[autoOpen,setAutoOpen]=useState(false);
 useEffect(()=>{function read(){try{setClosed(!!key&&localStorage.getItem(key)==='closed')}catch{/* browser storage disabled */}}read();const sync=(e:StorageEvent)=>{if(e.key===key){read();setAutoOpen(false)}};window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync)},[key]);
 useEffect(()=>{if(active)setAutoOpen(true)},[active]);
 const open=rail||!closed||autoOpen;
 function toggle(){const nextClosed=open;setClosed(nextClosed);setAutoOpen(false);try{if(key){if(nextClosed)localStorage.setItem(key,'closed');else localStorage.removeItem(key)}}catch{/* session-only fallback */}}
 return <section className="wc-nav-section"><h2><button type="button" onClick={toggle} aria-expanded={open} aria-controls={id}>{name}<Icon name="chevron" size={13}/></button></h2><div className="wc-group-body" id={id} data-open={open} inert={!open}><div>{children}</div></div></section>;
}
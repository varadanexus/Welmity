'use client';
import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
import './register.css';

export function RegisterDialog({title,caption,children,footer,close,busy}:{title:string;caption:string;children:ReactNode;footer?:ReactNode;close:()=>void;busy?:boolean}){
 const id=useId(),ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const node=ref.current!,root=document.documentElement,overflow=root.style.overflow,prior=document.activeElement;
  node.showModal();root.style.overflow='hidden';
  return()=>{node.close();root.style.overflow=overflow;if(prior instanceof HTMLElement)prior.focus({preventScroll:true})};
 },[]);
 return <dialog className="rg-modal wf" ref={ref} aria-labelledby={id} onCancel={e=>{e.preventDefault();if(!busy)close()}}>
  <div className="wf-top"><div><small>{caption}</small><h2 id={id}>{title}</h2></div><button aria-label="Close register" disabled={busy} onClick={close}>×</button></div>
  <div className="wf-panel rg-body">{children}</div>
  <div className="wf-bottom"><div className="wf-actions">{footer}<button disabled={busy} onClick={close}>Close</button></div></div>
 </dialog>;
}
export function IdentityMark({name,src}:{name:string;src?:string}){
 const [broken,fail]=useState(false);
 return <div className="rg-mark" aria-hidden>{src&&!broken?<img src={src} loading="lazy" alt="" onError={()=>fail(true)}/>:name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()}</div>;
}
export function Fields({items}:{items:Record<string,ReactNode>}){
 return <dl className="rg-fields">{Object.entries(items).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v==null||v===''?'—':v}</dd></div>)}</dl>;
}
export function Ticket({title,category,state,action,open,children}:{title:string;category:string;state:string;action:string;open:()=>void;children:ReactNode}){
 return <article className="rg-card rg-link"><div className="rg-head"><div><small>{category}</small><h3>{title}</h3></div><b className="rg-state" data-state={state}>{state}</b></div>
  {children}<button className="rg-open" onClick={open} aria-label={`${action}: ${title}`}>{action} →</button></article>;
}
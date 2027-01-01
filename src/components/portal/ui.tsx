'use client';
import {useEffect,useRef,type ReactNode} from 'react';
const paths:Record<string,string>={
 account:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 hospital:'M5 21V3h14v18M2 21h20M9 9h6M12 6v6M10 21v-5h4v5',
 doctor:'M5 3H3v6a5 5 0 0 0 10 0V3h-2M8 14v2a5 5 0 0 0 10 0v-3M18 13a3 3 0 1 0 0-6 3 3 0 1 0 0 6',
 heart:'M12 21 3 12C-2 4 8 0 12 7c4-7 14-3 9 5zM5 12h4l2-3 2 6 2-3h4',
 file:'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6M9 16h5',bank:'M2 9l10-6 10 6H2M5 12v6M12 12v6M19 12v6M2 21h20',
 chat:'M4 4h16v13H9l-5 4zM8 9h8M8 13h4',chart:'M3 3v18h18M8 17v-5M13 17V6M18 17V9',shield:'M12 2 3 6v5c0 5 4 9 9 11 5-2 9-6 9-11V6zM8 12l3 3 5-6',
 search:'M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0M15 15l6 6',menu:'M3 5h18M3 12h18M3 19h18',close:'M5 5l14 14M19 5 5 19',bell:'M4 17h16l-2-3V9a6 6 0 0 0-12 0v5zM10 20q2 3 4 0',down:'M6 9l6 6 6-6',help:'M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0M9 9a3 3 0 1 1 4 3l-1 2M12 17h.01',info:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM12 11v5M12 7.5h.01',lock:'M6 10V7a6 6 0 0 1 12 0v3M5 10h14v11H5zM12 15v2',arrow:'M4 12h16M14 6l6 6-6 6',clock:'M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0M12 6v6l4 2'
};
export function Icon({name}:{name:string}){return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>}
export const initials=(s:string)=>s.trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase();
export function stamp(v?:string){
 if(!v||!Number.isFinite(Date.parse(v)))return 'Not available';
 const short=v.length===10;
 return new Date(v).toLocaleString('en-GB',{timeZone:short?'UTC':undefined,day:'numeric',month:'short',year:'numeric',...(!short?{hour:'2-digit',minute:'2-digit',timeZoneName:'short'}:{})});
}
export function Badge({children}:{children:ReactNode}){return <span className="ep-badge" data-tone={/correction|draft|expir|renew|test|declined|suspend/i.test(String(children))?'gold':'teal'}>{children}</span>}
export function Card({title,children,action}:{title:string;children:ReactNode;action?:ReactNode}){return <section className="ep-card"><div className="ep-row"><h2>{title}</h2>{action}</div>{children}</section>}
export function Modal({title,close,children,drawer=false,footer}:{title:string;close:()=>void;children:ReactNode;drawer?:boolean;footer?:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const dialog=ref.current!;dialog.showModal();return()=>dialog.close()},[]);
 return <dialog ref={ref} aria-label={title} className={drawer?'ep-drawer':''} onCancel={e=>{e.preventDefault();close()}}><header className="ep-modal-head"><h2>{title}</h2><button aria-label="Close" type="button" onClick={close}><Icon name="close"/></button></header><div className="ep-modal-body">{children}</div>{footer&&<footer className="ep-modal-foot">{footer}</footer>}</dialog>;
}
export function Status({children,tone='teal'}:{children:ReactNode;tone?:'teal'|'gold'|'red'|'slate'}){return <span className="ep-status" data-tone={tone}>{children}</span>}
export function Metric({label,value,detail,icon}:{label:string;value:ReactNode;detail?:ReactNode;icon?:string}){return <article className="ep-metric">{icon&&<Icon name={icon}/>}<small>{label}</small><strong>{value}</strong>{detail&&<p>{detail}</p>}</article>}
export function EmptyState({title='Nothing to show yet',children,action}:{title?:string;children?:ReactNode;action?:ReactNode}){return <div className="ep-empty"><strong>{title}</strong>{children&&<p>{children}</p>}{action}</div>}
export function Timeline({items}:{items:{date:string;title:string;note?:string}[]}){return items.length?<ol className="ep-timeline">{items.map((x,i)=><li key={i}><strong>{x.title}</strong><small>{stamp(x.date)}</small>{x.note&&<p>{x.note}</p>}</li>)}</ol>:<p>No recent activity in this workspace.</p>}
export function Table({headers,rows}:{headers:string[];rows:ReactNode[][]}){return rows.length?<div className="ep-scroll" tabIndex={0}><table><thead><tr>{headers.map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((cells,i)=><tr key={i}>{cells.map((c,j)=><td key={j}>{c??'—'}</td>)}</tr>)}</tbody></table></div>:<p>No matching records in this view.</p>}
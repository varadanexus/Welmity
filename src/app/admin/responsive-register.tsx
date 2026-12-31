import {useState,type ReactNode} from 'react';

export function useSelectionMode(clear:()=>void){
 const [active,set]=useState(false);
 return {active,toggle(){if(active)clear();set(!active)}};
}

export function SelectionTools({mode,count,limit,page,onPage,busy,children}:{
 mode:ReturnType<typeof useSelectionMode>;count:number;limit?:number;page:boolean;onPage:(checked:boolean)=>void;busy?:boolean;children?:ReactNode;
}){
 return <div className="er-select"><button type="button" disabled={busy} aria-pressed={mode.active} onClick={mode.toggle}>{mode.active?'Done':'Select'}</button>
 {mode.active&&<><label><input type="checkbox" disabled={busy} checked={page} onChange={e=>onPage(e.target.checked)}/> Select page</label>
 <span role="status">{count}{limit?` / ${limit}`:''} selected</span>{count>0&&children}</>}</div>;
}

const paths={doctor:'M5 4v5a5 5 0 0 0 10 0V4M4 4h2m8 0h2M10 14v2a5 5 0 0 0 10 0v-3m0 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4',hospital:'M5 21V4h14v17M3 21h18M12 7v6m-3-3h6m-5 11v-5h4v5',prospect:'M3 6h18v13H3zM3 6l9 7 9-7',partnership:'M10 8l3-3a5 5 0 0 1 7 7l-3 3M14 16l-3 3a5 5 0 0 1-7-7l3-3M8 16l8-8'};
const profile=['primary','designation','branch_name','hospital_type','city','state','country'];
const badges=['registration','verification','verified','stage','status','priority'];
const secondaryStates=['affiliation','partnership','portal','publication','listing','provenance'];
const human=(s:string)=>s.replace(/[_-]+/g,' ').replace(/^./,c=>c.toUpperCase());

// Identity is supplied separately so a hidden name can fall back to a permitted reference.
export function RegisterRow({kind,name,reference,scope,logo,open,disabled,choice,columns,label,render,actions,alerts}:{
 kind:keyof typeof paths;name:string;reference?:string;scope?:string;logo?:ReactNode;open?:()=>void;disabled?:boolean;
 choice?:{checked:boolean;change:(checked:boolean)=>void;disabled?:boolean};columns:string[];label:(key:string)=>string;
 render:(key:string)=>ReactNode;actions?:ReactNode;alerts?:ReactNode;
}){
 const title=name||reference||'Record';
 const extra=columns.filter(k=>!profile.includes(k)&&!badges.includes(k));
 const shown=(keys:string[])=>keys.filter(k=>columns.includes(k));
 const status=(k:string)=>{const v=render(k);return typeof v==='string'&&v!=='—'?human(v):v};
 return <div className="er-row" role="listitem">
  <div className="er-head">
   {choice&&<label className="er-check"><input type="checkbox" aria-label={'Select '+title+' '+(reference||'')} disabled={choice.disabled} checked={choice.checked} onChange={e=>choice.change(e.target.checked)}/></label>}
   <span className="er-icon" aria-hidden="true">{logo||<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[kind]}/></svg>}</span>
   <div className="er-title">{open?<button className="er-name" type="button" disabled={disabled} onClick={open}>{title}</button>:<strong className="er-name">{title}</strong>}
    {reference&&name&&<span className="er-ref">{reference}</span>}{scope&&<span className="er-scope">Scope: {scope}</span>}
   </div>
  </div>
  <div className="er-meta"><div className="er-profile">{shown(profile).map(k=><span key={k} title={label(k)}>{render(k)}</span>)}</div>
   <div className="er-states">{shown(badges).map(k=><span key={k}>{['verification','verified','priority'].includes(k)?label(k)+': ':''}{status(k)}</span>)}{alerts}</div>
  </div>
  <div className="er-actions">{actions}</div>
  {!!extra.length&&<details><summary aria-label={'More details for '+title}>More details</summary><dl>{extra.map(k=><div key={k}><dt>{label(k)}</dt><dd>{secondaryStates.includes(k)?status(k):render(k)}</dd></div>)}</dl></details>}
 </div>;
}
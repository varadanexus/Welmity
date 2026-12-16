'use client';
import {useEffect,useId,useRef,type ReactNode} from 'react';
import './record-modal.css';
export const recordFormId='welmity-record-form';
type Props={title:string;eyebrow:string;busy:boolean;close:()=>void;write:boolean;saveLabel:string;error?:string;children:ReactNode};
export default function RecordModal({title,eyebrow,busy,close,write,saveLabel,error,children}:Props){
 const ref=useRef<HTMLDialogElement>(null);const titleId=useId();
 useEffect(()=>{const el=ref.current;if(el&&!el.open)el.showModal();return()=>{if(el?.open)el.close()}},[]);
 return <dialog ref={ref} aria-labelledby={titleId} className="wa-modal wa-record-modal" onCancel={e=>{e.preventDefault();if(!busy)close()}}>
  <header className="wr-header"><div><span className="wa-eyebrow">{eyebrow}</span><h2 id={titleId}>{title}</h2></div><button type="button" aria-label="Close dialog" disabled={busy} onClick={close}>×</button></header>
  <div className="wr-body wh-detail" aria-busy={busy}>{children}</div>
  <footer className="wr-footer">{error&&<p className="wa-error" role="alert">{error}</p>}<div className="wr-actions"><button type="button" className="wa-secondary" disabled={busy} onClick={close}>{write?'Cancel':'Close'}</button>{write&&<button type="submit" form={recordFormId} className="wa-primary" disabled={busy}>{busy?'Saving…':saveLabel}</button>}</div></footer>
 </dialog>
}

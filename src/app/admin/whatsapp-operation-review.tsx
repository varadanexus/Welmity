'use client';
import {useEffect,useRef,type ReactNode} from 'react';
export function OperationReview({children,back,apply}:{children:ReactNode;back:()=>void;apply:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close()},[]);
 return <dialog ref={ref} className="woc-dialog" onCancel={back} aria-label="Confirm changes"><h2>Apply live settings?</h2><p>Changes affect new admissions. Existing reservations are not cancelled. Increasing limits can increase charges.</p>{children}<div className="woc-actions"><button type="button" className="wa-secondary" onClick={back}>Back</button><button type="button" className="wwa-primary" onClick={apply}>Confirm changes</button></div></dialog>;
}
export function Allocation({value,change,disabled}:{value:string;change:(s:string)=>void;disabled:boolean}){
 return <label>Monthly allocation (₹)<input required name="cap" inputMode="decimal" maxLength={12} value={value} onChange={e=>change(e.target.value)} disabled={disabled} placeholder="0 to pause"/></label>;
}
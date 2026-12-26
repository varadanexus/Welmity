'use client';
import {useId,useState,type ComponentPropsWithoutRef} from 'react';
import {passwordChecks,passwordHelp,passwordMinimum,passwordByteLimit} from '../lib/admin/password-policy.mjs';
import styles from './password-field.module.css';

type Props=Omit<ComponentPropsWithoutRef<'input'>,'type'|'value'> & {
 label:string; value?:string; newCredential?:boolean; match?:string;
};
export default function PasswordField({label,newCredential=false,match,value,...props}:Props){
 const uid=useId(),id=props.id??uid;
 const [visible,reveal]=useState(false);
 const [wasFilled,setFilled]=useState(!!value);
 if(wasFilled!==!!value){setFilled(!!value);if(!value)reveal(false)}
 const rules=newCredential?passwordChecks(value??''):[];
 const valid=rules.every(rule=>rule.met);
 const error=!value?'':!valid?passwordHelp:match!==undefined&&value!==match?'Passwords must match.':'';
 const action=`${visible?'Hide':'Show'} ${label.toLowerCase()}`;
 return <div className={styles.field}>
  <label htmlFor={id}>{label}</label>
  <div className={styles.control}>
   <input autoComplete={newCredential||match!==undefined?'new-password':'current-password'}
    minLength={newCredential?passwordMinimum:undefined} maxLength={passwordByteLimit}
    {...props} value={value} id={id} type={visible?'text':'password'} spellCheck={false} autoCorrect="off" autoCapitalize="none"
    aria-describedby={newCredential||match!==undefined?uid+'-help':props['aria-describedby']}
    ref={node=>{node?.setCustomValidity(error)}}/>
   <button type="button" disabled={props.disabled} aria-label={action} title={action} aria-controls={id}
    onClick={()=>reveal(v=>!v)}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
     {visible?<path d="M3 3l18 18M10 5.2A11 11 0 0 1 22 12a16 16 0 0 1-3 4M6 6.5A15 15 0 0 0 2 12q4 7 10 7 2.8 0 5-1.5M10 10a3 3 0 0 0 4 4"/>:<><path d="M2 12q4-7 10-7t10 7q-4 7-10 7T2 12Z"/><circle cx="12" cy="12" r="3"/></>}
    </svg>
   </button>
  </div>
  {newCredential?<div id={uid+'-help'} className={styles.rules}>
   <progress aria-label="Password requirements met" max={rules.length} value={value?rules.filter(r=>r.met).length:0}/>
   {rules.map(({label,met})=><span key={label} data-met={!!value&&met}>{value&&met?'✓':'○'} {label}</span>)}
   <small role="status">{value?(valid?'All requirements met.':'Still needed: '+rules.filter(r=>!r.met).map(r=>r.label).join(', ')):''}</small>
  </div>:match!==undefined?<small id={uid+'-help'} role="status">{error}</small>:null}
 </div>;
}
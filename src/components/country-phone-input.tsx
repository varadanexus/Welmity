'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {countryDialCodes} from './country-dial-codes';
import {nationalDisplay,patientNumber,validMobile} from '../lib/patient-number';
import './country-phone-input.css';
type Country=readonly [string,string,string];
type Props={value:string;onChange:(value:string)=>void;disabled?:boolean;required?:boolean;label?:string;testOnly?:boolean;patient?:boolean;residence?:string};
const flag=(iso:string)=>/^[A-Z]{2}$/.test(iso)?String.fromCodePoint(...Array.from(iso,c=>127397+c.charCodeAt(0))):'';
const neutral:Country=['','Select code',''];
const us=countryDialCodes.find(c=>c[0]==='US')!;
function forNumber(value:string,prefer:Country=us):Country{
 if(prefer[2]&&value.startsWith(prefer[2]))return prefer;
 const matches=countryDialCodes.filter(c=>value.startsWith(c[2])).sort((a,b)=>b[2].length-a[2].length);
 return matches[0]??prefer;
}
const searchKey=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export default function CountryPhoneInput({value,onChange,disabled=false,required=false,label='Mobile number',testOnly=false,patient=false,residence,lang,words:t}:Props&{lang?:string;words?:Record<string,string>}){
 const regions=lang?new Intl.DisplayNames([lang],{type:'region'}):null;
 const display=(c:Country)=>!c[0]?t?.countryCode??c[1]:regions&&/^[A-Z]{2}$/.test(c[0])?regions.of(c[0])??c[1]:c[1];
 const [country,setCountry]=useState<Country>(()=>patient&&!value?neutral:forNumber(value));
 useEffect(()=>{
  const next=countryDialCodes.find(c=>c[1]===residence);
  if((patient||next)&&!phoneRef.current?.value)setCountry(next??neutral);
 },[residence,patient]);
 const selected=value&&!value.startsWith(country[2])?forNumber(value,country):country;
 const [open,setOpen]=useState(false);const [query,setQuery]=useState('');
 const inputId=useId(),panelId=useId(),helpId=useId();
 const searchRef=useRef<HTMLInputElement>(null),toggleRef=useRef<HTMLButtonElement>(null),rootRef=useRef<HTMLDivElement>(null),phoneRef=useRef<HTMLInputElement>(null);
 useEffect(()=>{if(open)searchRef.current?.focus()},[open]);
 useEffect(()=>{if(!open)return;function outside(e:PointerEvent){if(e.target instanceof Node&&!rootRef.current?.contains(e.target))setOpen(false)}document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside)},[open]);
 const local=!selected[2]?value:value.startsWith(selected[2])?value.slice(selected[2].length):'';
 const q=searchKey(query.trim());
 const matches=open?countryDialCodes.filter(c=>searchKey(c.join(' ')+' '+display(c)).includes(q)):[];
 function choose(c:Country){setCountry(c);if(c[2]!==selected[2])onChange(patient&&local?c[2]+local:'');setOpen(false);setQuery('');phoneRef.current?.focus()}
 function change(raw:string){
  if(patient){
   const next=patientNumber(raw,selected[2]);
   if(next.startsWith('+'))setCountry(forNumber(next,selected));
   onChange(next);return;
  }
  const cleaned=raw.replace(/[^\d+]/g,'');

  if(cleaned.startsWith('+')){const candidate=forNumber(cleaned,selected);const digits=cleaned.replace(/\D/g,'').slice(0,15);setCountry(candidate);onChange(digits?`+${digits}`:'');return}
  if(!selected[2]){onChange(cleaned.slice(0,15));return}
  const digits=cleaned.replace(/\D/g,'').slice(0,15-(selected[2].length-1));onChange(digits?selected[2]+digits:'');
 }
 // Test accounts are restricted on the server as well. Never enable a real number here.
 const validTest=!testOnly||!value||/^\+120255501\d{2}$/.test(value);
 const validInternational=!value||(patient?validMobile(value):/^\+[1-9]\d{1,14}$/.test(value));
 const [editing,setEditing]=useState(false);
 useEffect(()=>{phoneRef.current?.setCustomValidity(!validInternational?t?.invalid??'Enter an international number.':!validTest?'Use a reserved fictional +1 202-555-0100 to 0199 number for this test.':'')},[validTest,validInternational,t]);
 return <div className="wphone" ref={rootRef} onKeyDown={e=>{if(e.key==='Escape'&&open){e.preventDefault();e.stopPropagation();setOpen(false);toggleRef.current?.focus()}}}>
  <label htmlFor={inputId}>{label}{required?' *':''}</label>
  <div className="wphone-row" dir="ltr"><button ref={toggleRef} type="button" className="wphone-toggle" disabled={disabled} aria-label={`${t?.countryCode??'Country code'}: ${display(selected)} ${selected[2]}`} aria-expanded={open&&!disabled} aria-controls={panelId} onClick={()=>{setQuery('');setOpen(o=>!o)}}><span>{selected[0]} {selected[2]||(t?'+':'+ Code')}</span><span aria-hidden="true">▾</span></button><input ref={phoneRef} id={inputId} type="tel" dir="ltr" inputMode="tel" autoComplete="tel-national" value={patient&&!editing?nationalDisplay(local,selected[2]):local} onFocus={()=>setEditing(true)} onBlur={()=>setEditing(false)} placeholder={testOnly&&selected[2]==='+1'?'2025550101':t?.phone??'Mobile number'} required={required} disabled={disabled} aria-describedby={testOnly?helpId:undefined} onChange={e=>change(e.target.value)}/></div>
  {open&&!disabled&&<div id={panelId} className="wphone-panel"><input ref={searchRef} type="search" aria-label={t?.countrySearch??'Search countries or calling codes'} placeholder={t?.countrySearch??'Search country, ISO or +code'} value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(matches.length===1)choose(matches[0])}}}/><div className="wphone-results" role="group" aria-label={t?.country??'Available countries'}>{matches.map(c=><button type="button" key={c[0]} aria-pressed={selected[0]===c[0]} onClick={()=>choose(c)}><span>{patient&&<span aria-hidden="true">{flag(c[0])} </span>}{display(c)} <small dir="ltr">({c[0]})</small></span><strong dir="ltr">{c[2]}</strong></button>)}{!matches.length&&<p>{t?.noCountry??'No matching countries.'}</p>}</div></div>}
  {testOnly&&<small id={helpId} className="wphone-help">Test only: use a fictional US +1 202-555-0100 to 0199 number. Other codes are for UI preview; WhatsApp delivery is disabled.</small>}
 </div>
}

'use client';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {usePathname} from 'next/navigation';
import {locales,localeOf,direction,contactLanguages} from '../lib/locales';
import CountryPhoneInput from './country-phone-input';
import {liveCountries,liveLanguages,validateLiveEnquiry,consentVersion} from '../lib/amity-live';
import {countryDialCodes} from './country-dial-codes';
import {liveStatus} from '../lib/amity-status';
import type {Words} from '../lib/translation';
import './edition.css';
import './edition-direction.css';

export function EnglishPicker({links}:{links:Words}){
 const path=usePathname();
 const [slots,set]=useState<HTMLElement[]>([]);
 useEffect(()=>{
  if(links.en!==path)return;
  try{
   const code=localeOf(localStorage.getItem('welmity.language')||'');
   if(path==='/'&&code!=='en'&&links[code]&&!location.hash&&!location.search&&!document.referrer)location.replace(links[code]);
  }catch{}
  const update=()=>{
   const next=['edition-picker','edition-drawer-picker'].map(id=>document.getElementById(id)).filter((el):el is HTMLElement=>!!el);
   set(prev=>prev.length===next.length&&next.every((node,i)=>node===prev[i])?prev:next);
  };
  update();const observer=new MutationObserver(update);
  observer.observe(document.body,{childList:true,subtree:true});return()=>observer.disconnect();
 },[path,links]);
 if(links.en!==path)return null;
 const picker=<EditionMenu links={links} label="Language" lang="en"/>;
 return slots.length?<>{slots.map(slot=>createPortal(picker,slot,slot.id))}</>:picker;
}
export function EditionMenu({links,lang,label}:{links:Words;lang:string;label:string}){
 const active=localeOf(lang);
 const menu=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  function close(event:PointerEvent){if(menu.current&&!menu.current.contains(event.target as Node))menu.current.open=false}
  document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);
 },[]);
 return <details ref={menu} className="wi-picker globe" onKeyDown={e=>{if(e.key==='Escape'&&menu.current){menu.current.open=false;menu.current.querySelector('summary')?.focus()}}}>
  <summary aria-label={`${label} · ${locales[active]}`} title={`${label} · ${locales[active]}`}>
   <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.4" ry="9.5"/><path d="M2.5 12h19M4 7.2Q12 10 20 7.2M4 16.8Q12 14 20 16.8"/></svg>
   <bdi className="language-name" lang={active} dir={direction(active)}>{locales[active]}</bdi>
   <bdi className="language-code" dir="ltr">{active.toUpperCase()}</bdi>
  </summary>
  <nav aria-label={label}>{Object.entries(locales).map(([code,name])=>links[code]?
   <a key={code} href={links[code]} hrefLang={code} lang={code} dir={direction(code)} aria-current={active===code?'page':undefined} onClick={e=>{try{localStorage.setItem('welmity.language',code)}catch{}if(['#contact','#resources','#main','#request','#guides'].includes(location.hash))e.currentTarget.hash=location.hash}}>{name}{active===code?' ✓':''}</a>:
   <span key={code} lang={code} dir={direction(code)} aria-disabled="true">{name}</span>)}</nav>
 </details>;
}
export function Callback({t,lang,preview=false}:{t:Words;lang:string;preview?:boolean}){
 const [ready,set]=useState<boolean|null>(null),[busy,wait]=useState(false),[message,tell]=useState(''),[reference,done]=useState('');
 const [phone,number]=useState(''),[country,reside]=useState('');
 const id=useRef(''),lock=useRef(false);
 useEffect(()=>{if(preview)return;liveStatus().then(v=>set(v?.enquiries===true)).catch(()=>set(false))},[preview]);
 const countries=new Intl.DisplayNames([lang],{type:'region'}),names=new Intl.DisplayNames([lang],{type:'language'});
 const codes=Object.keys(contactLanguages);
 return <section id="contact"><h2>{t.send}</h2><p>{t.warning}</p><a dir="ltr" href={preview?undefined:"mailto:enquiries@welmity.com"}>enquiries@welmity.com</a>
 {reference?<p role="status">{t.received}: <bdi>{reference}</bdi> · {t.notBooked}</p>:!preview&&!ready?<p role="status">{ready===null?t.checking:t.unavailable}</p>:<form method="post" noValidate onChange={()=>{id.current='';tell('')}} onSubmit={async e=>{
  e.preventDefault();if(preview||lock.current)return;
  const f=new FormData(e.currentTarget),email=String(f.get('email')).trim();
  if(!!email===!!phone)return tell(t.choice);
  id.current||=crypto.randomUUID();
  const payload=validateLiveEnquiry({interfaceLanguage:lang,requestId:id.current,name:f.get('name'),country:f.get('country'),method:email?'email':'phone',contact:email||phone,language:f.get('language'),relationship:f.get('relation'),source:'contact',consent:f.has('consent'),consentVersion});
  if(!payload)return tell(t.invalid);
  lock.current=true;wait(true);tell('');
  try{const response=await fetch('/api/amity-live',{method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'enquiry',...payload}),signal:AbortSignal.timeout(12000)});
   if(response.status===429)return tell(t.retry);
   if(response.status===400)return tell(t.rejected);
   const result=await response.json();if(!response.ok||typeof result.reference!=='string'||!result.reference.trim())throw Error();done(result.reference);number('');reside('');
  }catch{tell(t.failed)}finally{wait(false);lock.current=false}
 }}><fieldset disabled={preview||busy}><label>{t.name}<input name="name" autoComplete="name" maxLength={100} required/></label>
  <label>{t.country}<select name="country" required value={country} onChange={e=>reside(e.target.value)}><option value="">—</option>{liveCountries.map(v=>{const code=countryDialCodes.find(c=>c[1]===v)?.[0];return <option key={v} value={v}>{code&&/^[A-Z]{2}$/.test(code)?countries.of(code):t.other}</option>})}</select></label>
 <label>{t.language}<select name="language" defaultValue={liveLanguages[codes.indexOf(lang)]??'Other'}>{liveLanguages.map((v,i)=><option key={v} value={v}>{codes[i]?names.of(codes[i]):t.other}</option>)}</select></label>
 <label>{t.relation}<select name="relation" required defaultValue=""><option value="">—</option>{['self','family','other'].map(k=><option key={k} value={k}>{t[k]}</option>)}</select></label>
  <p>{t.choice}</p><label>{t.email}<input type="email" name="email" autoComplete="email" dir="ltr" maxLength={254}/></label>
  <CountryPhoneInput patient lang={lang} words={t} label={t.phone} residence={country} value={phone} disabled={preview||busy} onChange={v=>{number(v);id.current='';tell('')}}/>
  <label><input type="checkbox" name="consent" required/> {t.consent}</label><p role="alert">{message}</p><button>{busy?t.sending:t.send}</button></fieldset></form>}
 </section>;
}
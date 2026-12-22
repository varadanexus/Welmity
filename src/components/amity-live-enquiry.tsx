'use client';
import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {liveCountries,liveLanguages,trackLive,type LiveSource} from '../lib/amity-live';
import CountryPhoneInput from './country-phone-input';
import {countryDialCodes} from './country-dial-codes';
import {Icon} from './public-home';
import styles from './amity-lead-form.module.css';

import {actions,categories,relations,compatibleCallback,serviceTransport,type Service,type WebsiteRequest} from '../lib/website-request';
import {Preferences} from './preferences';
const countries=[...new Set([...countryDialCodes.map(c=>c[1]),...liveCountries])];
import {codes} from './converter';
import {attribution,contextError} from '../lib/enquiry-context';
import {validMobile} from '../lib/patient-number';
import {useLanguage} from './public-language';
import {Email} from './email';
import {departments,type Box} from '../lib/contacts';
import {Pick} from './preferences';
type Props={box?:Box;children?:React.ReactNode;custom?:boolean;onResidence?:(country:string)=>void;source:LiveSource;label?:string;service?:Service;initial?:string;context?:Record<string,string[]>};
export default function AmityLiveEnquiry({source,label='Request a callback',service='callback',initial='',context={},box=departments[service],children,custom,onResidence}:Props){
 const [expanded,enable]=useState(false);
 const transport=expanded&&source==='contact'?serviceTransport:null;
 const scope=JSON.stringify([service,context]);
 const business=service==='partner',legacy=service==='callback'||service==='contact'&&!custom;
 const {t,locale}=useLanguage();const title=t(actions[service]);
 const inline=source==='contact';
 const [available,setAvailable]=useState<boolean|null>(null),[telemetry,setTelemetry]=useState(false);
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[reference,setReference]=useState('');
 const [country,setCountry]=useState(''),[phone,setPhone]=useState(''),[email,setEmail]=useState('');
 const [consent,setConsent]=useState(false);
 const requestId=useRef(''),inFlight=useRef(false),started=useRef(false);
 const name=useRef<HTMLInputElement>(null),relationship=useRef<HTMLSelectElement>(null),language=useRef<HTMLSelectElement>(null);
 const list=useId();
 useEffect(()=>{requestId.current='';setConsent(false);setError('');setReference('')},[scope]);
 const residence=countries.find(c=>c.toLowerCase()===country.trim().toLowerCase());
 useEffect(()=>{const ac=new AbortController();fetch('/api/amity-live',{cache:'no-store',signal:ac.signal,credentials:'omit'}).then(r=>r.ok?r.json():null).then(v=>{if(!ac.signal.aborted){const enabled=source==='contact'&&v?.website===true&&v?.enquiries===true;enable(enabled);setAvailable(enabled?true:!legacy||custom?false:source==='chat'?v?.chatEnquiries===true:v?.enquiries===true);setTelemetry(v?.activity===true);}}).catch(()=>{if(!ac.signal.aborted)setAvailable(false)});return()=>ac.abort();},[source,legacy,custom]);
 useEffect(()=>{if(open)name.current?.focus()},[open]);
 function begin(event:React.FocusEvent<HTMLFormElement>){
  const field=event.target;
  if(inline&&matchMedia('(max-width:760px)').matches){
   requestAnimationFrame(()=>{
    if(document.activeElement!==field)return;
    const rect=field.getBoundingClientRect();
    if(rect.top<0||rect.bottom>(window.visualViewport?.height??innerHeight)-12){
     field.scrollIntoView({block:'center',behavior:'instant'});
    }
   });
  }
  if(!available||started.current)return;
  started.current=true;
  if(telemetry)trackLive('form_opened',source);
 }
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!available||inFlight.current||reference||!consent)return;
  if(!residence)return setError('Select a listed country or choose Other.');
  if(!transport&&phone&&email)return setError('Use one contact method. Remove either the number or the email address.');
  if(!phone&&!email)return setError('Enter a mobile number or email address.');
  if(phone&&!validMobile(phone))return setError('Check the country calling code and national number.');
  if(email&&!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(email))return setError('Check the email address, including the domain.');
  requestId.current ||= crypto.randomUUID();
  const fullName=name.current?.value.trim().normalize('NFC')||'';
  if(fullName.length<2||!/^[\p{L}\p{M}][\p{L}\p{M} .’'-]*$/u.test(fullName))return setError('Check your full name.');
  const preferences=structuredClone(context);
  for(const [key,value] of new FormData(event.currentTarget)){
   if(typeof value==='string'&&value.trim())(preferences[key]??=[]).push(value.trim());
  }
  if(preferences['Enquiring for']&&relationship.current)preferences['Enquiring for']=[relations[relationship.current.value as keyof typeof relations]];
  const request:WebsiteRequest={department:box,requestId:requestId.current,name:fullName,country:residence,phone,email,language:language.current?.value||'',
   relationship:(relationship.current?.value||'other') as keyof typeof relations,service,category:categories[service],page:location.pathname,source:'Website',consent:true,consentVersion:'website-service-v1',preferences};
  if(preferences.Currency&&!codes.includes(preferences.Currency[0]))return setError('Select a three-letter currency.' );
  if(transport){
   Object.assign(preferences,attribution(new URLSearchParams(location.search),locale));
   const problem=contextError(service,preferences);if(problem)return setError(problem);
  }
  const method=preferences['Preferred contact method']?.[0];
  if((method==='Email'&&!email)||((method==='Telephone'||method==='WhatsApp')&&!phone))return setError('Enter details for your preferred contact method.');
  const payload=compatibleCallback(request,source);
  if(!transport&&!payload)return setError('This country or relationship is not supported for online requests yet. Nothing was sent.');
  inFlight.current=true;setBusy(true);setError('');
  try{
   const response=transport?await transport(request):await fetch('/api/amity-live',{method:'POST',credentials:'omit',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'enquiry',...payload}),signal:AbortSignal.timeout(12000)});
   const result=await response.json();
   if(response.status===429)return setError('Please wait before trying again. Your details are still here.');
   if(response.status===400)return setError('Please check your contact details and selections. Your request was not accepted.');
   if(!response.ok||typeof result?.reference!=='string'||!result.reference.trim())throw Error();
   if(!inFlight.current||request.requestId!==requestId.current)return;setReference(result.reference.trim());setCountry('');setPhone('');setEmail('');setConsent(false);
  }catch{setError('We could not confirm your request. Please try again.')}
  finally{inFlight.current=false;setBusy(false)}
 }
 if(available===null&&(!inline||process.env.NODE_ENV!=='development'))return <p role="status">Checking callback availability…</p>;
 if(!available&&(!inline||process.env.NODE_ENV!=='development'))return source==='chat'?<Link className={styles.action} href="/contact">Contact and assistance →</Link>:<aside className="assist-options">
  <p className="eyebrow">Private planning</p><h2>Start with a checklist</h2>
  <p>Callbacks are unavailable. Prepare your questions without sharing contact details.</p>
  <Link className="btn btn-primary" href="/plan">Create a checklist →</Link>
  <Link className="entry" href="/compare">Compare two estimates <span aria-hidden="true">→</span></Link>
  <Link className="entry" href="/faq">Questions families ask <span aria-hidden="true">→</span></Link>
  <p>Keep medical records and personal details out of chat. <Link href="/privacy">Privacy notice</Link></p>
 </aside>;
 if(reference)return <div className={styles.card} role="status"><strong>{legacy?'Callback request received':'Request received'}</strong><p>Reference: {reference}</p><p>Thank you for reaching out to WELMITY. Our team can use your contact details to discuss the next step.</p><p>This does not confirm an appointment, treatment or response time.</p></div>;
 if(!inline&&!open)return <button type="button" className={styles.action} onClick={()=>setOpen(true)}>{label} →</button>;
 return <section className={`${styles.card} callback-card ${inline?styles.wideCard:''}`} aria-label={title}>
  <strong>{title}</strong>
  <p role="status">{available===null?'Checking availability…':available?'For non-urgent enquiries only.':<>To request assistance, please email our team.</>}</p>
  <form aria-describedby={error?list+"-error":undefined} method="post" autoComplete="off" className={styles.form} onSubmit={submit} onFocus={begin} onChange={()=>{requestId.current='';setError('')}}>
   <fieldset disabled={busy}><p className="wide">Please leave out medical records, passport details and payment information. Contact permission is not marketing consent.</p>
    {children}
    {!custom&&!legacy&&service!=='plan'&&<Preferences country={country} service={service} initial={initial}/>}
    {!legacy&&service!=='plan'&&<strong className="wide contact-divider">Contact details</strong>}
    <label>{t("Full name")}<input ref={name} autoComplete="name" minLength={2} maxLength={100} required/></label>
    <label>{t("Country of residence")}<input list={list} value={country} onChange={e=>{setCountry(e.target.value);onResidence?.(e.target.value)}} autoComplete="country-name" required placeholder="Search or select"/></label>
    <datalist id={list}>{(inline?countries:liveCountries).map(v=><option key={v} value={v}/>)}</datalist>
    {!business&&<><label>Enquiring for<select key={context["Enquiring for"]?.[0]} ref={relationship} defaultValue={Object.entries(relations).find(([,v])=>v===context["Enquiring for"]?.[0])?.[0]||""} required><option value="" disabled>{t("Select")}</option>{Object.entries(relations).filter(([v])=>inline||['self','family','other'].includes(v)).map(([v,t])=><option key={v} value={v}>{!inline&&v==='family'?'Family member':t}</option>)}</select></label>
    <label>{t("Preferred language")}<select ref={language} defaultValue="" required><option value="" disabled>{t("Select")}</option>{(transport?[...liveLanguages.slice(0,-1),'Bengali','Russian','Swahili','Other']:liveLanguages).map(v=><option key={v}>{v}</option>)}</select></label>

    </>}
    {!legacy&&<Pick label="Preferred contact method" values={['Email','Telephone','WhatsApp','No preference']}/>}
    {!legacy&&<><label>Preferred contact time<input name="Contact time" type="time"/></label><label>Time zone<select name="Time zone" defaultValue=""><option value="">{t("Select")}</option>{['UTC',...Intl.supportedValuesOf('timeZone')].map(zone=><option key={zone}>{zone}</option>)}</select></label></>}
    <CountryPhoneInput patient label="Mobile number (WhatsApp)" required={service!=='callback'} value={phone} onChange={v=>{setPhone(v);setError('')}} disabled={busy}/>
    <label>{business?'Official email address':t('Email address')}<input required={service!=='callback'} type="email" autoComplete="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <label lang="en" dir="ltr" className={styles.check}><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/>I agree to be contacted by WELMITY regarding my enquiry. I’m 18 or older, authorised to share these details and agree to their storage.</label>
    <p className="policy"><Link href="/patient-consent">Patient consent</Link> · <Link href="/privacy" target="_blank" rel="noopener">Privacy Policy</Link> · {legacy?'Use mobile or email.':'No medical records.'}</p>
   </fieldset>
   {error&&<p id={list+"-error"} role="alert">{error}</p>}
   <button type="submit" disabled={!available||busy||!consent} className={inline?'btn btn-primary':styles.action}>{busy?'Submitting…':title} <Icon name="arrow" size={18}/></button>
   {!inline&&<button type="button" disabled={busy} onClick={()=>{if(telemetry)trackLive('form_cancelled',source);setOpen(false);started.current=false;requestId.current='';setCountry('');setEmail('');setPhone('');setConsent(false);setError('')}}>Cancel</button>}
  </form>{inline&&<><small>Prefer to email us?</small><Email box={box}/></>}
 </section>;
}

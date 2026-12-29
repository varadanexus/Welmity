'use client';
import {useCopy,ContentLink} from './edition-context';
import {ContentLink as Link} from './edition-context';
import {useState,useEffect,useRef} from 'react';
import {Icon} from './public-home';
import {useLanguage} from './public-language';
import {SymbolIcon} from './symbol';
const support=[
 ['plane','Flight bookings & airport assistance'],['hotel','Hotel & accommodation bookings'],
 ['car-front','Transportation & hospital transfers'],['file-check','Medical visa & documentation assistance'],
 ['languages','Language & cultural assistance'],['users','Family & companion support'],
 ['hand-heart','Personalised stay & dietary assistance'],['heart-pulse','Recovery & return travel arrangements']
] as const;
import Enquiry from './amity-live-enquiry';
import {countryDialCodes} from './country-dial-codes';
import {specialities,eligibility,emergency} from '../lib/specialities';
import {Choice,countries} from './choice';
import {Converter,Currency,suggest} from './converter';
import {Email} from './email';
import {cities} from '../lib/india-cities';
let pendingDestination='';
export function Stay(){
 const tr=useCopy();
const {t}=useLanguage();return <><section className="parchment"><div className="wrap duo"><div><h2>{tr("You focus on your health.")}<br/><em>{tr("We’ll help take care of the rest.")}</em></h2><p>{tr("Your healthcare journey involves more than treatment alone. From booking your flights and arranging comfortable accommodation to coordinating airport transfers, hospital visits and your return journey, our team helps take care of the practical details so you and your family can focus on what matters most — your health and recovery.")}</p><p>{tr("Whether you are travelling alone or with a loved one, a dedicated patient coordinator can help organise arrangements before departure, during your stay and as you prepare to return home.")}</p><Link className="btn btn-primary" href="/travel-support">{tr("Arrange my travel →")}</Link></div><div><h3>{t("Support beyond the hospital")}</h3><div className="features stay-services">{support.map(([icon,title],i)=><div className="feature" key={icon}><SymbolIcon name={icon} size={28}/><div><b><small>0{i+1}</small>{tr(title)}</b></div></div>)}</div></div></div></section><Destinations/></>}
export function Destinations(){
 const tr=useCopy();
return <><section className="wrap section" id="cities"><h2>{tr("Explore healthcare destinations in India")}</h2><p>{tr("Start with the hospital campus and its diagnostic and rehabilitation facilities. Ask the international desk about accessible transfers, interpreter hours and nearby rooms for a companion.")}</p><div className="tiles">{cities.map(([city,state,text])=><Link className="tile destination" key={city} href="/travel-support#request" onNavigate={()=>{pendingDestination=city}}><Icon name="pin"/><h3>{city}</h3><b>{state}</b>{tr(text)}<strong>{tr("Plan my visit →")}</strong></Link>)}</div><Link href="/destinations/india">{tr("Read the India guide →")}</Link></section></>}
const plans=[['Essential Care','Hospital coordination','Specialist appointment assistance','Treatment estimate guidance','Documentation guidance','Follow-up coordination'],['Comprehensive Care','Essential Care preferences','Airport assistance','Accommodation assistance','Local transportation','Interpreter assistance','Recovery stay planning'],['Signature Care','Comprehensive Care preferences','Dedicated concierge request','Premium accommodation preferences','Personalised transportation','Enhanced family assistance','Personalised itinerary']];
const areas='cardiology medical-oncology orthopaedics-joint-replacement spine-surgery neurosurgery fertility-ivf-reproductive-medicine cosmetic-surgery dentistry ophthalmology preventive-health-check-ups physical-medicine-rehabilitation yoga-wellness'.split(' ');
const steps={plan:['How can we help?','Healthcare preferences','Travel and stay','Budget and preferences','Review and connect'],travel:['Travel details','Services required','Contact details'],packages:['Treatment preferences','Stay preferences','Additional assistance','Budget and contact']};
import {services,rooms,language,transport} from '../lib/enquiry-context';
const needs=['Pre-travel consultation','Flight booking assistance','Accommodation reservations','Airport pickup and drop-off','Local transportation','Hospital transfers','Medical visa assistance','Interpreter assistance','Companion arrangements','Dietary and accessibility requirements','Recovery and return travel assistance','Explore treatment options','Find a hospital or specialist','Request a second opinion','Understand treatment costs','Arrange an appointment','Plan medical travel','Request a complete healthcare package',"I'm not sure where to begin"];
const arrival='Expected arrival date',departure='Expected departure date',dest='Destination city in India',people='Number of accompanying persons',pats='Number of patients',dates='Travel dates',spec='Medical speciality';

export function Builder({mode}:{mode:keyof typeof steps}){
 const tr=useCopy();

 const [index,move]=useState(0),[data,save]=useState<Record<string,string>>(mode==='travel'?{[pats]:'1',[people]:'0',[dates]:'Undecided'}:{}),[selected,choose]=useState<string[]>([]),[country,reside]=useState(''),[mobile,compact]=useState(false),[expanded,expand]=useState(false);
 const node=useRef<HTMLHeadingElement>(null),travel=mode==='travel',plan=mode==='plan',pack=mode==='packages',labels=steps[mode],last=index===labels.length-1;
 useEffect(()=>{if(travel&&pendingDestination){const city=pendingDestination;save(old=>({...old,[dest]:city}));pendingDestination=''}const media=matchMedia('(max-width:900px)'),sync=()=>compact(media.matches);sync();media.addEventListener('change',sync);return()=>media.removeEventListener('change',sync)},[travel]);
 const put=(k:string,v:string)=>save(old=>({...old,[k]:v,...(/budget/i.test(k)&&v?{Currency:old.Currency??(suggest(country)||'INR')}:{})}));
 function go(i:number){move(i);requestAnimationFrame(()=>{node.current?.focus({preventScroll:true});node.current?.scrollIntoView({block:'start'})})}
 const stay=selected.some(x=>/accommodation|apartments|Guesthouse/.test(x)),interpret=selected.includes('Interpreter assistance'),drive=selected.some(x=>/Airport|transportation|transfers|intercity/.test(x));
 const fields=(keys:string[])=>keys.map(k=>{
 const options:Record<string,readonly string[]>={'Journey type':['One-way','Return','Flexible'],'Hotel category':['Hotel','Serviced apartment','Guesthouse','Extended stay','Accessible room'],[dates]:['Confirmed','Flexible','Undecided'],[spec]:[...specialities.map(x=>x.name),'Not sure yet'],'Preferred consultation method':['Online','In person','Not sure yet'],'Insurance availability':['Yes','No','Not sure yet'],'Enquiring for':['Myself','Parent','Spouse','Child','Other family member','Another person']};
 const type=k===arrival||k===departure||k==='Check-in date'||k==='Check-out date'?'date':/Number of|budget|Budget per|nights/.test(k)?'number':'text';
 return <label key={k}>{tr(k)}{options[k]?<select value={data[k]||''} onChange={e=>put(k,e.target.value)}><option value="">{tr("Select")}</option>{options[k].map(x=><option key={x} value={x}>{tr(x)}</option>)}</select>:/country/i.test(k)||k===dest?<Choice label={k} free options={k===dest?cities.map(([city])=>city):countries} value={data[k]||''} onChange={v=>put(k,v)}/>:<input autoComplete="off" type={type} maxLength={100} min={type==='number'?k===pats||k==='Number of rooms'||k==='Number of guests'?1:0:k==='Check-out date'?data['Check-in date']:k===departure?data[arrival]:undefined} step={/budget/i.test(k)?'any':undefined} required={(k===arrival||k===departure)&&data[dates]==='Confirmed'||travel&&k===pats} value={data[k]||''} onChange={e=>put(k,e.target.value)}/>}</label>});
 const duration=(Date.parse(data[departure])-Date.parse(data[arrival]))/86400000,area=specialities.find(x=>x.name===data[spec]);
 const currency=data.Currency??(suggest(country)||'INR');
 const budget=(k:string)=><>{fields([k])}<Currency value={currency} set={v=>put('Currency',v)} named={!pack}/><Converter source={currency} amount={data[k]||''}/></>;
 const cards=(list:string[])=><div className="tiles wide">{list.map((v,i)=><button type="button" key={v} className="choice" aria-pressed={selected.includes(v)} onClick={()=>choose(old=>old.includes(v)?old.filter(x=>x!==v):[...old,v])}><Icon name={selected.includes(v)?'check':/flight|airport|travel|departure|arrival/i.test(v)?'plane':(['globe','search','message','calendar','home','message','pin','people'] as const)[i%8]}/>{tr(v)}</button>)}</div>;
 const summary:Record<string,string[]>={};
 for(const [k,v] of Object.entries(data))if(v&&(!travel||!((!stay&&rooms.includes(k))||(!interpret&&language.includes(k))||(!drive&&transport.includes(k)))))summary[k]=[v];
 if(!travel||stay)summary.Currency=[currency];else delete summary.Currency;
 if(selected.length)summary.Assistance=selected;
 if(Number.isFinite(duration)&&duration>=0)summary.Duration=[`${duration} nights`];
 if(travel)summary.Travellers=[String(+data[pats]+ +data[people])];
 return <>{pack&&<section className="wrap section"><h2>{tr("Compare care preferences")}</h2><p>{tr("Choose a starting point, not a fixed package. Services depend on availability and written confirmation. Request a personalised quotation.")}</p><div className="tiles">{plans.map(([title,...items])=><div className="tile" key={tr(title)}><h3>{tr(title)}</h3>{items.map(x=><span key={x}>{tr(x)}</span>)}<button className="choice" aria-pressed={data.Plan===title} onClick={()=>put('Plan',title)}>{tr("Select")} {tr(title)}</button></div>)}</div><h2>{tr("Treatment areas")}</h2><div className="tiles">{areas.map(slug=>{const x=specialities.find(s=>s.slug===slug)!;return <div className="tile" key={slug}><strong>{tr(x.name)}</strong><ContentLink plain href={'/specialities/'+slug}>{tr("Explore treatment →")}</ContentLink><button className="edit" onClick={()=>{put(spec,x.name);go(0)}}>{tr("Request estimate →")}</button></div>})}</div></section>}
 <section className="wrap section builder" id="request"><div className="layout"><div><p className="eyebrow">{tr("Step")} {index+1} {tr("of")} {labels.length}</p><progress aria-label={tr("Planning progress")} value={index+1} max={labels.length}/><h2 id="current-step" tabIndex={-1} ref={node}>{tr(labels[index])}</h2>

 {!last&&<form key={index} method="post" autoComplete="off" className="planner-step" onSubmit={e=>{e.preventDefault();if(!area?.urgent&&!(duration<0))go(index+1)}}><div className="inputs">
 {plan&&index===0&&<><p className="wide">{tr("Choose what you need from a dedicated patient coordinator. Your treating clinician advises on care.")}</p>{cards(needs)}</>}
 {((plan&&index===1)||(pack&&!index))&&fields([spec,'Treatment or procedure','Preferred hospital','Preferred city',...(plan?['Enquiring for','Preferred consultation method','Expected treatment timeframe']:[])])}
 {((travel&&!index)||(plan&&index===2))&&<>{fields(['Travelling from country','Departure city',dest,'Arrival airport (optional)','Journey type',dates,arrival,departure,pats,people,'Preferred hospital'])}{travel&&fields(['Additional practical requirements'])}{plan&&fields(['Accommodation preferences','Visa guidance','Airport assistance','Interpreter requirements','Local transportation'])}</>}
 {pack&&index===1&&fields(['Accommodation category','Expected duration in nights',people,'Room preferences'])}
 {pack&&index===2&&cards(['Treatment coordination','Flight booking assistance','Accommodation reservations','Companion assistance','Airport assistance','Transportation','Interpreter','Visa guidance','Concierge assistance','Recovery stay'])}
 {travel&&index===1&&<><p className="wide">{tr("Select hotel accommodation, an apartment or an extended stay to add your reservation preferences.")}</p>{cards(services)}{stay&&<>{budget(rooms[0])}{fields(rooms.slice(1))}</>}{interpret&&fields(language)}{drive&&fields(transport)}{selected.includes(services[0])&&<Email box="visa"/>}</>}
 {plan&&index===3&&<>{budget('Estimated treatment budget')}{fields(['Accommodation budget','Insurance availability','Additional assistance required'])}<Converter amount={data['Accommodation budget']||''} source={currency}/></>}
 </div>{area?.urgent&&<p role="alert">{tr(emergency)}</p>}{area?.restricted&&<p>{tr(eligibility)}</p>}{duration<0&&<p role="alert">{tr("Departure cannot precede arrival.")}</p>}
 <button className="btn btn-primary" disabled={area?.urgent||duration<0||travel&&index===1&&!selected.length}>{tr("Continue →")}</button>{plan&&index===2&&<button className="edit" type="button" onClick={()=>{save(old=>Object.fromEntries(Object.entries(old).filter(([k])=>!['Travelling from country','Departure city',dest,'Arrival airport (optional)',dates,arrival,departure,pats,people,'Accommodation preferences','Visa guidance','Airport assistance','Interpreter requirements','Local transportation'].includes(k))));go(3)}}>{tr("Skip travel")}</button>}</form>}
 <div hidden={!last} className="request-area"><Enquiry source="contact" service={travel&&stay&&selected.every(v=>/accommodation|apartments|Guesthouse/.test(v))?'stay':mode} custom context={summary} onResidence={reside}>{pack&&<div className="inputs wide">{budget('Estimated budget')}</div>}{plan&&fields(['Suitable contact time'])}</Enquiry></div>
 {index>0&&<button className="edit" onClick={()=>go(index-1)}>{tr("← Back")}</button>}<p>{tr("Assistance is subject to availability. Your request is not a reservation. We confirm supplier terms and costs with you before booking. No payments are taken here. Please leave out medical details.")}</p></div>
 <details className="overview" open={!mobile||expanded} onToggle={e=>{if(mobile)expand(e.currentTarget.open)}}><summary>{tr("Your")} {pack?tr("package"):tr("journey")} {tr("summary")}</summary><div aria-live="polite"><p>{data['Departure city']||tr('Departure')} <Icon name="plane"/> {data[dest]||data['Preferred city']||tr('India')}</p>{Object.entries(summary).map(([k,v])=><p key={k}><b>{tr(k==='Duration'?'Expected duration in nights':k)}</b><br/>{k==='Duration'?duration:['Assistance','Travel dates','Journey type','Hotel category','Medical speciality','Preferred consultation method','Insurance availability','Enquiring for','Plan'].includes(k)?v.map(tr).join(', '):v.join(', ')}</p>)}</div>{labels.slice(0,index).map((label,i)=><button className="edit" key={label} onClick={()=>go(i)}>{tr("Edit")} {tr(label)}</button>)}</details></div></section></>
}

'use client';
import {useCopy} from './edition-context';
import {Choice} from './choice';
import {useState,useEffect} from 'react';
import {choices,eligibility,specialities} from '../lib/specialities';
import type {Service} from '../lib/website-request';
export const assistance=['Accommodation','Airport assistance','Local transportation','Interpreter assistance','Visa guidance','Appointment coordination','Recovery and return planning'];
export const purposes=['Explore treatment options','Plan a consultation','Understand estimated costs','Travel coordination','Travel and accommodation bookings','Speak to a patient coordinator','Plan follow-up'];
export const reviews=['Review an existing diagnosis','Explore treatment alternatives','Review a proposed surgery','Review an existing treatment plan','Explore specialist care in India','Other','Not sure yet'];
export function Pick({label,values,initial='',required=false}:{label:string;values:readonly string[];initial?:string;required?:boolean}){
 const tr=useCopy();

 return <label>{tr(label)}<select name={label} defaultValue={initial} required={required}><option value="">{tr("Select")}</option>{values.map(v=><option key={v} value={v}>{tr(v)}</option>)}</select></label>;
}
function Field({label,type='text',min}:{label:string;type?:string;min?:number|string}){
 const tr=useCopy();
return <label>{tr(label)}<input autoComplete="off" name={label} type={type} min={min} maxLength={90} step={type==='number'?1:undefined}/></label>}
const money=['USD','INR','EUR','GBP','AED','SAR','OMR','BDT','NGN','KES','CAD','AUD','Other'];
import {Currency,Converter,suggest} from './converter';
export function Preferences({service,initial,country=''}:{service:Service;initial:string;country?:string}){
 const tr=useCopy();

 const [speciality,setSpeciality]=useState(initial);
 const [estimate,change]=useState('');
 const [manual,set]=useState<string|null>(null),currency=manual??(suggest(country)||'INR');
 const travel=service==='travel',cost=service==='cost',compare=service==='compare';
 const [today,setToday]=useState('');
 useEffect(()=>{const now=new Date();setToday(new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10))},[]);
 return <>{!travel&&<><label>{tr("Medical speciality")}<Choice label="Medical speciality" name="Medical speciality" required value={speciality} onChange={setSpeciality} options={initial?[initial]:choices}/></label>
 {specialities.find(x=>x.name===speciality)?.restricted&&<p className="wide">{tr(eligibility)}</p>}</>}
 {['consult','opinion','speciality','records','hospital','services'].includes(service)&&<><Field label="Preferred destination"/><Field label="Preferred timeframe"/></>}
 {['consult','opinion','speciality','records'].includes(service)&&<><Pick label="Consultation format" values={['In person','Online before travel','No preference']}/><Field label="Subspeciality"/></>}
 {service==='records'&&<Pick required label="Records assistance" values={['Organise records','Translation assistance','Prepare for specialist review']}/>}
 {service==='hospital'&&<Field label="Preferred hospital"/>}
 {service==='opinion'&&<Pick label="Purpose of second opinion" values={reviews} required/>}
 {['guide','services','about','speciality','hospital'].includes(service)&&<Pick label="What assistance do you need?" values={purposes}/>}
 {(cost||compare)&&<><Field label="Treatment or procedure"/><Field label="Preferred city in India"/><Field label={cost?'Preferred hospital (optional)':'Preferred hospitals (optional)'}/>
 {compare&&<><Field label="Accreditation preference"/><Field label="Other practical requirements"/><label>{tr("Estimated budget (optional)")}<input name="Estimated budget (optional)" type="number" min="0" step="any" value={estimate} onChange={e=>{change(e.target.value);if(e.target.value)set(currency)}}/></label><Field label="Expected treatment date" type="date" min={today}/><Pick label="Comparison type" values={['Find suitable hospitals','Review existing estimates','1:1 coordinator guidance']}/></>}
 <Currency named value={currency} set={set}/><Converter source={currency} amount={compare?estimate:undefined}/><Pick label="Room preference" values={['Private','Shared','Suite','No preference']}/></>}
 {cost&&<><Field label="Number of accompanying persons" type="number" min={0}/><Field label="Expected travel month" type="month" min={today.slice(0,7)}/></>}
 {travel&&<><Field label="Destination city"/><Field label="Expected arrival date" type="date" min={today}/><Field label="Number of travellers" type="number" min={1}/><Field label="Expected duration of stay (days)" type="number" min={1}/><Pick label="Accommodation preference" values={['Hotel','Serviced apartment','Near the hospital','Accessible accommodation','No preference']}/></>}
 {(travel||cost)&&<details className="wide fold" open={travel}><summary>{tr("Assistance required")}</summary><div className="assist-list">{(cost?['Hospital quotation','Specialist consultation','Diagnostics','Hospital stay','Accommodation','Flights','Transportation','Companion expenses','Facilitation charges']:assistance).map(v=><label key={v}><input type="checkbox" name="Assistance" value={v}/>{v}</label>)}</div></details>}
 </>;
}

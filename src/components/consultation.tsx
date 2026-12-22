'use client';
import {useState} from 'react';
import {choices,eligibility,specialities} from '../lib/specialities';
import {Pick} from './preferences';
import Enquiry from './amity-live-enquiry';
import {Icon} from './public-home';
export function Consultation({follow=false}:{follow?:boolean}){
 const [method,set]=useState(''),[area,choose]=useState('');
 return <div className="request-area"><h2>Consultation preference</h2><p>Subject to provider availability. Please do not send medical records.</p><div className="tiles">{['Online consultation','In-person consultation','Second opinion'].map(x=><button className="choice" aria-pressed={method===x} onClick={()=>set(x)} key={x}><Icon name="message"/>{x}</button>)}</div><Enquiry service={follow?'recovery':'consult'} source="contact" custom context={method?{consultation:[method]}:{}}><label>Medical speciality<select required name="speciality" value={area} onChange={e=>choose(e.target.value)}><option value="">Select</option>{choices.map(x=><option key={x}>{x}</option>)}</select></label>{specialities.find(x=>x.name===area)?.restricted&&<p>{eligibility}</p>}<label>Preferred date<input type="date" name="date"/></label><Pick label="Interpreter required" values={['Yes','No','Unsure']}/></Enquiry></div>
}

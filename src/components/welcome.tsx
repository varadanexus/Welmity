'use client';
import {useEffect,useState} from 'react';
import {usePathname} from 'next/navigation';
import {specialities} from '../lib/specialities';
const prompts:Record<string,string>={
 '/why-india':'Considering treatment in India? I can help you explore hospitals, treatment costs and travel options.',
 '/':'Planning treatment in India? Let me help you get started.', '/treatments':'Need help finding the right speciality?', '/second-opinion':'Need help requesting a specialist review?', '/cost-planner':'Would you like help estimating your treatment expenses?', '/compare':'Need assistance comparing hospitals?', '/travel-support':'Planning your journey to India?', '/about':'Would you like to know more about WELMITY?', '/contact':'Let me help you reach the right department.', '/how-it-works':'Would you like me to guide you through the process?', '/packages':'Would you like help creating a personalised healthcare package?', '/partners':'Interested in exploring a partnership with WELMITY?', '/faq':'Still looking for an answer?'
};
let shown=false;
export function Welcome({open}:{open:boolean}){
 const path=usePathname(),area=specialities.find(x=>path==='/specialities/'+x.slug);
 const [visible,set]=useState(false);
 useEffect(()=>{
  const dismiss=()=>set(false),key=(e:KeyboardEvent)=>{if(e.key==='Escape')dismiss()},focus=(e:Event)=>{if((e.target as Element)?.closest?.('form,input,select,textarea,dialog,.builder'))dismiss()};
  const mark=()=>{shown=true;try{sessionStorage.setItem('amity-welcome','1')}catch{}};
  if(open){dismiss();mark();return}
  const timer=setTimeout(()=>{
   try{if(sessionStorage.getItem('amity-welcome'))return}catch{}
   if(shown||document.hidden||document.querySelector('dialog[open],form:focus-within,input:focus,textarea:focus,select:focus,.builder:focus-within'))return;
   mark();set(true);
  },6200);
  document.addEventListener('keydown',key);document.addEventListener('focusin',focus);
  return()=>{clearTimeout(timer);document.removeEventListener('keydown',key);document.removeEventListener('focusin',focus)};
 },[open]);
 if(!visible||open||!path)return null;
 return <div className="welcome"><button type="button" aria-label="Dismiss greeting" onClick={()=>set(false)}>×</button><strong>Hello, I’m AMITY.</strong><p>{area?`Exploring ${area.name}? I can help you find planning resources.`:prompts[path]||'Your WELMITY virtual assistant. How can I help you today?'}</p>
 {path==="/travel-support"||path==="/packages"||path==="/compare"||path==="/contact"?<a href="#request" onClick={()=>set(false)}>Explore this request →</a>:null}{area?.urgent?<p>For emergencies, contact local emergency services immediately.</p>:<>{path==='/partners'?<a href="#opportunities">Explore partnerships</a>:<a href={area?'/compare':'/treatments'}>{area?'Compare hospitals':'Explore treatments'}</a>}<a href="/cost-planner">Request a cost estimate</a><a href="/second-opinion">Get a second opinion</a><a href="/contact">Speak to our team</a></>}</div>
}

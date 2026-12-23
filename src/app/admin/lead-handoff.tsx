'use client';
import {currentLeadScope,invalidateLeadCache} from './lead-cache';
import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {usePathname,useRouter} from 'next/navigation';

const routes={email:'email?page=email-compose',whatsapp:'whatsapp?page=whatsapp-inbox','contact-directory':'contact-directory?page=directory-enquiries','call-management':'call-management'};
type Channel=keyof typeof routes;
type Target={actor:string;id:string;path:string;until:number};
type Contact={actor:string;code:string;reference:string;phone:string|null;email:string|null;revision:number;expires_at:string};
const TargetContext=createContext<{lead?:Contact;transfer?:(channel:Channel,id:string)=>void}>({});
export const useHandoff=()=>useContext(TargetContext);

export function LeadTransfer({actor,page,children}:{actor:string;page:string;children:ReactNode}){
 const path=usePathname()+(page?'?page='+page:'');const router=useRouter();
 const [target,setTarget]=useState<Target>();
 const [result,setResult]=useState<{target:Target;lead?:Contact}>();
 const active=target?.path===path&&target.actor===actor?target:undefined;
 useEffect(()=>{
  if(!active){setResult(undefined);return}
  const ac=new AbortController();
  let timer=setTimeout(()=>setTarget(undefined),Math.max(0,active.until-Date.now()));
  fetch('/api/welmity-admin',{method:'POST',cache:'no-store',signal:ac.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'leads',leadScope:currentLeadScope(),op:'detail',id:active.id})}).then(async r=>{
   if(!r.ok)throw Error();const {lead}=await r.json();if(ac.signal.aborted)return;
   if(!lead.handoff||lead.reference!==active.id||lead.archived_at||!(Date.parse(lead.contact_until)>Date.now()))throw Error();
   clearTimeout(timer);timer=setTimeout(()=>setTarget(undefined),Math.min(active.until,Date.parse(lead.contact_until),lead.expires_at?Date.parse(lead.expires_at):active.until)-Date.now());
   const {code,reference,email,revision,expires_at}=lead;const phone=active.path.includes('/whatsapp?')?lead.whatsapp||lead.phone:lead.phone;setResult({target:active,lead:{actor:active.actor,code,reference,phone,email,revision,expires_at}});
  }).catch(()=>{if(!ac.signal.aborted)setResult({target:active})});
  return ()=>{ac.abort();clearTimeout(timer)};
 },[active]);
 useEffect(()=>{setTarget(t=>t&&t.path!==path?undefined:t)},[path]);
 const transfer=(channel:Channel,id:string)=>{const destination='/admin/workspaces/'+routes[channel];setTarget({id,path:destination,actor,until:Date.now()+600000});router.push(destination)};
 if(active&&result?.target!==active)return <p role="status">Checking lead access…</p>;
 const lead=active?result?.lead:undefined;
 return <TargetContext.Provider value={{lead,transfer}}>
  {active&&<section className="wa-panel"><p>{lead?`${lead.code} · Check recipient identity and channel permission before contacting. Nothing has been sent.`:'Lead unavailable.'}</p><button onClick={()=>setTarget(undefined)}>Clear handoff</button></section>}
  <div key={active?.id??'normal'} style={{display:'contents'}}>{children}</div>
 </TargetContext.Provider>;
}

export function CallRecord(){
 const {lead}=useHandoff();const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);
 if(!lead?.phone)return null;
 return <form className="wa-panel" onSubmit={async e=>{e.preventDefault();if(busy)return;const value=new FormData(e.currentTarget).get('result');setBusy(true);
  try{const r=await fetch('/api/welmity-admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'leads',leadScope:currentLeadScope(),op:'call',id:lead.reference,revision:lead.revision,value})});if(!r.ok)throw Error();invalidateLeadCache(lead.actor);setMessage('Call logged in lead history. Open Leads to schedule any follow-up.')}
  catch{setMessage('Call not confirmed. Reopen the lead and check its history.')}finally{setBusy(false)}
 }}><h2>Manual call · {lead.code}</h2><p>{lead.phone}</p><label>Outcome <select name="result" required defaultValue=""><option value="">Choose outcome</option>{['Reached','No answer','Call back requested','Wrong number','Declined'].map(x=><option key={x}>{x}</option>)}</select></label><button disabled={busy||!!message}>Log completed attempt</button><p role="status">{message}</p></form>;
}
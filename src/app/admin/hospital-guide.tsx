'use client';
import {captions,pretty} from './hospital-controls';
import {specialities} from '../../lib/specialities';

type Row=Record<string,unknown>;
const text=(x:unknown)=>String(x??'');
const strings=(v:unknown):string[]=>Array.isArray(v)?v:[];
const rows=(v:unknown):Row[]=>Array.isArray(v)?v:[];
export const steps=['general','legal','group','clinical','capacity','international','contact','hospital-credentials','media','manager','onboarding','review'];
export const phases=['Registration & Onboarding','Verification & Final Review','Partnership & Commercial Arrangements','Portal & Public Profile'];
const targets:Record<string,string>={operator:'legal',department:'clinical',specialties:'clinical',beds:'capacity'};
export const destination=(field:string)=>targets[field]??'general';
export function progress(h:Row){
 const c=h.completion as {registrationTotal:number;missing:string[]}|undefined;
 return c?Math.round(100*(c.registrationTotal-c.missing.length)/c.registrationTotal):0;
}
export function indicator(h:Row,key:string){
 if(!h.completion)return 'Not started';
 const missing=strings(h.missing),required=['country','zone','address','description',...strings(h.requirements)].filter(x=>destination(x)===key);
 if(key==='onboarding')return h.verified?'Verified':h.verification_hold||['synthetic','qa'].includes(text(h.provenance))?'Action required':'Verification pending';
 if(key==='review')return h.registration==='registered'?'Complete':h.registration==='submitted'?'Verification pending':missing.length||h.registration==='suspended'?'Action required':'In progress';
 if(key==='hospital-credentials')return rows(h.credentials).some(r=>r.renewal||r.expired)?'Action required':rows(h.credentials).some(r=>r.valid_now)&&!strings(h.missing_credentials).length?'Verified':'Verification pending';
 const recorded:Row={general:h.name,legal:h.legal_link,group:h.grouped,clinical:h.has_clinical,capacity:h.has_capacity,international:h.has_international,contact:strings(h.representatives).length,media:h.files,manager:strings(h.managers).length};
 if(required.some(x=>missing.includes(x)))return recorded[key]?'In progress':'Action required';
 return required.length||recorded[key]?'Complete':'Optional';
}
export function Journey({h,active,allowed,title,jump,dirty,busy,creating}:{h:Row;active:string;allowed:string[];title:Record<string,string>;jump:(k:string)=>void;dirty:Record<string,Row>;busy:boolean;creating:boolean}){
 return <nav aria-label="Hospital sections">{[steps.slice(0,10),steps.slice(10),['partnership','hospital-commercial'],['portal']].map((group,i)=><div key={i}><strong>Phase {i+1} · {phases[i]}</strong>{group.filter(k=>allowed.includes(k)).map(k=>{
  const index=steps.indexOf(k),state=dirty[k]?'Unsaved edits':index<0?'':indicator(h,k);
  return <button key={k} disabled={busy||creating} aria-current={active===k?'step':undefined} aria-pressed={active===k} onClick={()=>jump(k)}><b>{index<0?'↗':String(index+1).padStart(2,'0')}</b><span>{title[k]}{state&&<small>{state}</small>}</span></button>;
 })}</div>)}<button disabled={busy||creating} aria-pressed={active==='history'} onClick={()=>jump('history')}>Audit & Revision History</button></nav>;
}
function facts(v:Row){return Object.entries(v).filter(([,x])=>x!=null&&x!==''&&x!==false).map(([k,x])=>`${captions[k]??pretty(k)}: ${x===true?'Yes':text(x)}`).join(' · ')}
function date(v:unknown){return v?new Date(text(v)).toLocaleString():'Not recorded'}
export function Review({h,allowed,title,jump,final,canEdit}:{h:Row;allowed:string[];title:Record<string,string>;jump:(k:string,edit?:boolean)=>void;final:boolean;canEdit:boolean}){
 const sections=(h.sections??{}) as Row,org=rows(h.organizations),credentials=rows(h.credentials),missing=strings(h.missing);
 const content:Record<string,string[]>={
  general:[facts({hospital_id:h.hospital_id,name:h.name,branch_name:h.branch_name,hospital_type:h.hospital_type,address:h.address,city:h.city,state:h.state,country:h.country,postal_code:h.postal_code,zone:h.zone,currency:h.currency,website:h.website,description:h.description})],
  legal:org.filter(x=>x.kind==='legal_entity').map(facts),group:[text(h.group_name),...org.filter(x=>x.kind==='group').map(facts)],
  clinical:[strings(sections.specialties).map(s=>specialities.find(t=>t.slug===s)?.name??s).join(', '),...rows(sections.clinical).map(facts)],
  capacity:[facts({...sections.capacity as Row,beds:sections.beds,icu_beds:sections.icu_beds,facilities:sections.facilities})],international:[facts((sections.international??{}) as Row)],
  contact:strings(h.representatives),manager:strings(h.managers),media:[facts((h.files??{}) as Row)],
  'hospital-credentials':credentials.map(r=>[r.kind,r.category,r.issuer,r.reference,r.evidence_ref,r.status,r.valid_from&&'From '+text(r.valid_from).slice(0,10),r.expires_on&&'Expires '+text(r.expires_on).slice(0,10),r.expired?'Expired':r.renewal?'Renewal due':'',r.reviewed_at&&'Reviewed '+date(r.reviewed_at)].filter(Boolean).join(' · '))
 };
 const keys=steps.slice(0,10).filter(k=>allowed.includes(k)),optional=keys.filter(k=>indicator(h,k)==='Optional');
 return <div className="hg-review"><h3>{progress(h)}% of registration requirements met · {pretty(text(h.registration))}</h3>
 <p>{text(h.hospital_id)} · {text(h.name)} · {pretty(text(h.provenance))} · {text(h.registration_source)}</p>
 <p>Identity evidence: {text(h.evidence)||'Not recorded'} · Verification timestamp: {date(h.verified_at)}</p>
 {missing.map(x=><p key={x}>{captions[x]??pretty(x)} <button onClick={()=>jump(destination(x),canEdit)}>Resolve requirement</button></p>)}
 {allowed.includes('hospital-credentials')&&<button onClick={()=>jump('hospital-credentials')}>Review credential evidence & renewals</button>}
 {final&&<><p>Complete: {keys.filter(k=>['Complete','Verified'].includes(indicator(h,k))).map(k=>title[k]).join(' · ')||'None yet'}</p><p>Optional, not recorded: {optional.map(k=>title[k]).join(' · ')||'None'}</p><button onClick={()=>jump('onboarding')}>Review verification requirements</button></>}
 <div className="hg-cards">{keys.filter(k=>final||['legal','hospital-credentials','media'].includes(k)).map(k=><section key={k}><small>{indicator(h,k)}</small><h3>{title[k]}</h3>{content[k].some(Boolean)?content[k].filter(Boolean).map((v,i)=><p key={i}>{v}</p>):<p>No visible records</p>}<button onClick={()=>jump(k,canEdit)}>{canEdit&&!['hospital-credentials','media'].includes(k)?'Edit section':'Open section'}</button></section>)}</div>
 <small>Summary lists show up to 20 authorized records. Open a section for details.</small>
 <h3>Recent decisions</h3>{rows(h.decisions).map((r,i)=><p key={i}>{pretty(text(r.action).replace(/^site_/,''))} · {date(r.created_at)}</p>)}<button onClick={()=>jump('history')}>Audit & Revision History</button></div>;
}
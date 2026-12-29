export const liveEvents=['first_turn','next_turn','local_reply','medical_reply','safety_reply','model_reply','cached_reply','form_opened','step_two','form_cancelled'] as const;
export type LiveEvent=typeof liveEvents[number];
export type LiveSource='chat'|'contact';
export const liveFlags=['activity','enquiries','sandbox','enterprise'] as const;
export type LiveFlag=typeof liveFlags[number];
export type LiveFlags=Record<LiveFlag,boolean>&{revision:number;master:boolean};
export const consentVersion='welmity-callback-v1';
export const liveStages=['new','contacted','qualified','closed'] as const;
export type LiveStage=typeof liveStages[number];
export const transitions:Record<LiveStage,readonly LiveStage[]>={new:['new','contacted','closed'],contacted:['contacted','qualified','closed'],qualified:['qualified','contacted','closed'],closed:['closed']};
import {countryDialCodes} from '../components/country-dial-codes';
import {validMobile} from './patient-number';
export const liveCountries:readonly string[]=[...new Set([...countryDialCodes.map(c=>c[1]),'Other'])];
import {contactLanguages,locales,type Locale} from './locales';
export const liveLanguages=[...Object.values(contactLanguages),'Other'] as const;
export const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const oneOf=<T extends string>(v:unknown,values:readonly T[]):v is T=>typeof v==='string'&&values.includes(v as T);
export function validateLiveEvent(v:unknown):{source:LiveSource;event:LiveEvent}|null{
 if(!object(v)||!exact(v,['source','event'])||!oneOf(v.source,['chat','contact'] as const)||!oneOf(v.event,liveEvents))return null;
 if(v.source==='contact'&&!['form_opened','step_two','form_cancelled'].includes(v.event))return null;
 return {source:v.source,event:v.event};
}
export type LiveEnquiry={interfaceLanguage?:Locale;requestId:string;name:string;country:string;method:'email'|'phone'|'whatsapp';contact:string;language:string;relationship:'self'|'family'|'other';source:LiveSource;consent:true;consentVersion:typeof consentVersion};
export function validateLiveEnquiry(v:unknown):LiveEnquiry|null{
 if(!object(v))return null;
 const {interfaceLanguage,...fields}=v;
 if(Object.hasOwn(v,'interfaceLanguage')&&!oneOf(interfaceLanguage,Object.keys(locales) as Locale[]))return null;
 if(!exact(fields,['requestId','name','country','method','contact','language','relationship','source','consent','consentVersion'])||!uuid(v.requestId)||typeof v.name!=='string'||v.name.length>100||!oneOf(v.country,liveCountries)||!oneOf(v.language,liveLanguages)||!oneOf(v.method,['email','phone','whatsapp'] as const)||!oneOf(v.relationship,['self','family','other'] as const)||!oneOf(v.source,['chat','contact'] as const)||v.consent!==true||v.consentVersion!==consentVersion||typeof v.contact!=='string'||v.contact.length>254)return null;
 const name=v.name.trim().normalize('NFC'),contact=v.contact.trim();
 if(name.length<2||name.length>100||!/^[\p{L}\p{M}][\p{L}\p{M} .’'-]*$/u.test(name))return null;
 if(v.method==='email'?!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(contact):!validMobile(contact))return null;
 return {...(interfaceLanguage?{interfaceLanguage:interfaceLanguage as Locale}:{}),requestId:v.requestId,name,country:v.country,method:v.method,contact:v.method==='email'?contact.toLowerCase():contact,language:v.language,relationship:v.relationship,source:v.source,consent:true,consentVersion};
}
export function validateLiveFlag(v:unknown):{flag:LiveFlag;enabled:boolean;revision:number;attested:boolean}|null{
 if(!object(v)||!exact(v,['flag','enabled','revision','attested'])||!oneOf(v.flag,liveFlags)||typeof v.enabled!=='boolean'||typeof v.attested!=='boolean'||typeof v.revision!=='number'||!Number.isSafeInteger(v.revision)||v.revision<0||v.revision>=2147483647||v.flag==='enquiries'&&v.enabled&&!v.attested)return null;
 return {flag:v.flag,enabled:v.enabled,revision:v.revision,attested:v.attested};
}
export function validateLiveEdit(v:unknown):{reference:string;revision:number;status:LiveStage;followupOn:string|null}|null{
 if(!object(v)||!exact(v,['reference','revision','status','followupOn'])||!uuid(v.reference)||typeof v.revision!=='number'||!Number.isSafeInteger(v.revision)||v.revision<0||v.revision>=2147483647||!oneOf(v.status,liveStages))return null;
 const d=v.followupOn;if(d!==null&&(typeof d!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d))return null;
 return {reference:v.reference,revision:v.revision,status:v.status,followupOn:v.status==='closed'||typeof d!=='string'?null:d};
}
export type LiveEventRow={day:string;source:LiveSource;event:LiveEvent|'enquiry_saved';count:number};
export function liveTotals(rows:LiveEventRow[],source?:LiveSource){const out:Record<LiveEvent|'enquiry_saved',number>={first_turn:0,next_turn:0,local_reply:0,medical_reply:0,safety_reply:0,model_reply:0,cached_reply:0,form_opened:0,step_two:0,form_cancelled:0,enquiry_saved:0};for(const r of rows)if(!source||r.source===source)out[r.event]+=r.count;return out;}
// Only a fixed enum, never a visitor message or clinical terminology, leaves the browser.
export function trackLive(event:LiveEvent,source:LiveSource='chat'){
 if(process.env.NODE_ENV!=='production')return;
 void fetch('/api/amity-live',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'event',source,event}),cache:'no-store',signal:AbortSignal.timeout(5000),keepalive:true}).catch(()=>{});
}

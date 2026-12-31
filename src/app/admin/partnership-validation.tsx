'use client';
import {createContext,useContext} from 'react';
import type {Fields} from '../../lib/admin/partnership';

export const Issues=createContext<Fields>({});
export function Hint({name}:{name:string}){
 const problem=useContext(Issues)[name];
 return problem?<span className="pt-hint" id={'pt-error-'+name}>{problem}</span>:null;
}
export function validate(op:string,f:Fields,site:string,currency:string){
 const errors:Fields={};
 const need=(key:string,message:string)=>{if(!f[key]?.trim())errors[key]=message};
 const dates:Record<string,string[]>={renew:['starts','expires','renewal'],commercial:['starts','expires'],stage:['effective'],communicate:['follow_up'],negotiate:['follow_up']};
 for(const key of dates[op]||[]){
  const value=f[key];
  if(value&&(!/^\d{4}-\d\d-\d\d$/.test(value)||value<'1900-01-01'||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))errors[key]='Enter a valid date from 1900 onwards.';
 }
 if(op==='create'||op==='edit'){
  if(op==='create'&&!site)errors.hospital='Choose an existing hospital.';
  if(op==='create')need('stage','Choose an initial stage.');
  need('types','Select at least one classification.');need('scope','Describe the contractual scope.');
 }
 if(op==='assign'||op==='stage')need('reason','Give a reason for this change.');
 if(op==='stage'){need('stage','Select a new stage.');need('effective','Enter the effective date.');need('reference','Enter a supporting reference.')}
 if(op==='renew'){
  need('warning','Enter the number of warning days.');
  if(f.warning&&(!Number.isInteger(Number(f.warning))||Number(f.warning)<0||Number(f.warning)>730))errors.warning='Enter 0–730 whole days.';
 }
 if(op==='communicate'||op==='negotiate'){
  need('kind','Choose an activity.');need('summary','Enter an operational summary.');
  if(f.kind==='Rejected')need('reason','Explain the rejection.');
 }
 if(op==='review'||op==='commercial'){
  need('state','Choose a version status.');
  if(f.state==='Rejected')need('reviewNote','Explain why this proposal was rejected.');
  if(f.state==='Awaiting execution'){
   for(const key of ['legal','ethics','taxReview'])if(f[key]!=='Cleared')errors[key]='Clearance is required before execution preparation.';
   need('reviewNote','Provide the review reference.');
  }
 }
 if(op==='commercial'||op==='calculate'){
  const digits=['KWD','BHD','OMR'].includes(f.currency)?3:f.currency==='JPY'?0:2;
  const valid=(v:string,n=digits)=>/^\d{1,14}(\.\d+)?$/.test(v)&&(v.split('.')[1]?.length??0)<=n;
  if(op==='calculate'){
   if(f.currency!==currency)errors.currency=`Choose ${currency} for this version. No currency conversion is available.`;
   if(!valid(f.amount||''))errors.amount=`Enter a non-negative amount with at most ${digits} decimal places.`;
   return errors;
  }
  need('model','Select a model.');need('currency','Select a currency.');need('basis','Describe the calculation basis.');
  need('scope','Select a scope.');need('applies','Specify applicability or link the organization in step 02.');
  if(!/^\d{1,3}$/.test(f.priority))errors.priority='Enter a whole number from 0 to 999.';
  need('starts','Enter the effective date.');
  if(f.model&&!['Percentage','Tiered'].includes(f.model))need('fixed','Enter the fixed amount.');
  if(f.model==='Percentage'||f.model==='Hybrid'&&!f.tiers)need('rate','Enter the percentage rate.');
  for(const k of ['fixed','minimum','maximum'])if(f[k]&&!valid(f[k]))errors[k]=`Enter a non-negative amount with at most ${digits} decimals.`;
  for(const k of ['rate','taxRate'])if(f[k]&&(!valid(f[k],4)||Number(f[k])>100))errors[k]='Enter 0–100 with at most four decimals.';
  const units=(v:string)=>{const [whole,fraction='']=v.split('.');return BigInt(whole+fraction.padEnd(digits,'0'))};
  if(f.minimum&&f.maximum&&valid(f.minimum)&&valid(f.maximum)&&units(f.maximum)<units(f.minimum))errors.maximum='Maximum cannot be less than minimum.';
  if(f.model==='Tiered'||f.tiers){
   let lower=BigInt(0);
   for(const [i,band] of (f.tiers||'*:').split(/[,\n]/).entries()){
    const [end,rate]=band.split(':').map(v=>v.trim());
    if(end!=='*'&&(!valid(end)||units(end)<=lower)){errors.tiers=`Band ${i+1}: enter a higher upper bound in ${f.currency}.`;break}
    if(!valid(rate||'',4)||Number(rate)>100){errors.tiers=`Band ${i+1}: enter a rate from 0 to 100.`;break}
    if(end!=='*')lower=units(end);
   }
  }
 }
 if(['renew','commercial'].includes(op)&&f.starts&&f.expires&&f.starts>f.expires)errors.expires='Expiry must be on or after the effective date.';
 return errors;
}

export function contextual(message:string,op:string):Fields{
 if(op==='calculate')return {[message.includes('currency')?'currency':'amount']:message};
 if(message.startsWith('Overlapping'))return op==='review'?{state:'Resolve the overlap before review.'}:{scope:'Check the conflicting arrangement above.',priority:'Equal precedence cannot overlap.',starts:'Check the validity period.'};
 const rules:[RegExp,string][]=[[/transition date/i,'effective'],[/transition|preparation, signatories|initial stage/i,'stage'],[/scope is unavailable/i,'scope'],[/organization/i,op==='commercial'?'scope':'organization'],[/tier|band/i,'tiers'],[/proposal before|withdraw agreed/i,'state'],[/warning/i,'warning'],[/commercial version/i,'versionRef'],[/hospital/i,'hospital'],[/maximum/i,'maximum']];
 const key=rules.find(([pattern])=>pattern.test(message))?.[1];return key?{[key]:message}:{};
}
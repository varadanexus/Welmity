export const fieldTypes={text:'Text',contact:'Contact display name',date:'Date',time:'Time',number:'Number',tel:'Telephone number',email:'Email'};
export type InputField={key:string;label:string;type:keyof typeof fieldTypes};
export type Choice={id:string;name:string;language:string;category:string;kind:string;body:string;purpose:string|null;revision:number;version:number;enabled:boolean;reason:string;fields:InputField[];lastUsed?:string};
export const displayTemplate=(name:string)=>name.replace(/^welmity_/i,'').replace(/_w[a-f0-9]{32}$/,'').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
// Local supported subset: numbered text substitutions, never provider defaults.
const token=/\{\{([1-9]\d?)\}\}/g;
export function schemaKeys(body:string){
 if(!body.trim()||body.length>1024||/[{}]/.test(body.replace(token,'')))return null;
 const ids=[...new Set(Array.from(body.matchAll(token),m=>m[1]))].sort((a,b)=>Number(a)-Number(b));
 return ids.every((k,i)=>k===String(i+1))?ids:null;
}
export function validFields(keys:string[],fields:unknown):fields is InputField[]{
 return Array.isArray(fields)&&fields.length===keys.length&&fields.every((f,i)=>f&&Object.keys(f).sort().join()==='key,label,type'&&
  f.key===keys[i]&&typeof f.label==='string'&&!!f.label.trim()&&f.label.length<=80&&!/[\p{Cc}{}]/u.test(f.label)&&typeof f.type==='string'&&Object.hasOwn(fieldTypes,f.type));
}
export function validValue(type:InputField['type'],v:unknown):v is string{
 if(typeof v!=='string'||!v.trim()||v!==v.trim()||v.length>256||/[\p{Cc}\p{Zl}\p{Zp}\p{Cs}{}]| {5}/u.test(v)||!v.replace(/\p{Cf}/gu,'').trim())return false;
 switch(type){
  case 'date':return /^[1-9]\d{3}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
  case 'time':return /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  case 'number':return /^-?\d+(\.\d+)?$/.test(v)&&Number.isFinite(Number(v));
  case 'tel':return /^\+[1-9]\d{7,14}$/.test(v);
  case 'email':return /^[^\s@.]+(?:\.[^\s@.]+)*@(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,}$/i.test(v);
  case 'contact':case 'text':return true;
  default:return false;
 }
}
export function personalize(body:string,fields:InputField[],values:unknown){
 const keys=schemaKeys(body);
 if(!keys||!validFields(keys,fields)||!values||typeof values!=='object'||Array.isArray(values)||Object.keys(values).length!==keys.length)return null;
 const variables:Record<string,string>={};
 for(const {key,type} of fields){
  const v=(values as Record<string,unknown>)[key];
  if(!Object.hasOwn(values,key)||!validValue(type,v))return null;
  variables[key]=type==='time'?`${v} IST (UTC+05:30)`:v;
 }
 const rendered=body.replace(token,(_,k)=>variables[k]);
 return rendered.length<=1024?{variables,rendered}:null;
}
export const estimate=(price:number|null)=>price==null?'Estimate unavailable':`Estimated ${(price/10000).toLocaleString('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:4})}`;
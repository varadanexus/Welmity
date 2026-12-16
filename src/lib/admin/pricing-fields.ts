export type PriceField={key:string;label:string;kind?:'textarea'|'date'|'amount'|'select'|'treatment'|'hospital';options?:string[];required?:boolean;max?:number;hint?:string};
export const pricingModules=['treatment-pricing','packages'];
export const isPricingModule=(m:string)=>pricingModules.includes(m);
const currency:PriceField={key:'currency',label:'Currency',kind:'select',options:['INR','USD','EUR','GBP','AED','OMR']};
const status:PriceField={key:'status',label:'Internal status',kind:'select',options:['draft','active','archived'],hint:'Active is for internal use only. Nothing is published.'};
export const pricingFields:Record<string,PriceField[]>={
 'treatment-pricing':[
 {key:'title',label:'Procedure / quote title',required:true,max:150},{key:'treatment_slug',label:'Treatment',kind:'treatment',required:true},{key:'hospital_slug',label:'Hospital / branch',kind:'hospital',required:true},currency,
 {key:'cost_min',label:'Confidential hospital cost — low',kind:'amount',required:true},{key:'cost_max',label:'Confidential hospital cost — high',kind:'amount',required:true},{key:'estimate_min',label:'Indicative patient estimate — low',kind:'amount',required:true},{key:'estimate_max',label:'Indicative patient estimate — high',kind:'amount',required:true},
 {key:'starts_on',label:'Effective date',kind:'date'},{key:'expires_on',label:'Valid until',kind:'date'},{key:'inclusions',label:'Included services',kind:'textarea',max:2000},{key:'exclusions',label:'Excluded services',kind:'textarea',max:2000},{key:'source_ref',label:'Private written quotation reference',max:500,hint:'Reference only; no files or patient identifiers.'},{key:'notes',label:'Internal costing assumptions',kind:'textarea',max:2000},status],
 packages:[{key:'title',label:'Package name',required:true,max:150},{key:'treatment_slug',label:'Related treatment (optional)',kind:'treatment'},currency,{key:'estimate_min',label:'Indicative package fee — low',kind:'amount'},{key:'estimate_max',label:'Indicative package fee — high',kind:'amount'},
 {key:'description',label:'Package overview',kind:'textarea',max:2000},{key:'inclusions',label:'Included coordination services',kind:'textarea',max:2000},{key:'exclusions',label:'Excluded services / separate bills',kind:'textarea',max:2000},{key:'terms',label:'Eligibility, limitations and cancellation terms',kind:'textarea',max:2000},{key:'starts_on',label:'Effective date',kind:'date'},{key:'expires_on',label:'Valid until',kind:'date'},status]
};

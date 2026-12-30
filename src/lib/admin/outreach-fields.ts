export const stages=['Not contacted','Contacted','Awaiting response','Interested','Meeting scheduled','Negotiation','On hold','Not interested','Converted'];
export const sections:Record<string,Record<string,string>>={
 'Campus':{name:'Hospital / campus',group:'Hospital group',campus:'Branch',hub:'Medical hub',country:'Country code',state:'State / UT',city:'City',locality:'Locality',address:'Area / address',website:'Website',focus:'Clinical focus',beds:'Beds (if sourced)',description:'Registration description'},
 'Accreditation · claims only':{evidence:'Accreditation evidence',evidenceType:'Evidence type',certificate:'NABH certificate no.',valid:'Valid through (as sourced)',verification:'Evidence / verification note',source:'Accreditation source',support:'Supporting source',extra:'Additional accreditation source'},
 'Representatives':{person:'Contact person / role',phone:'Phone / WhatsApp',email:'Email',route:'Published contact route',contactSource:'Contact source'},
 'International desk':{level:'International contact level',deskPhone:'International desk phone / WhatsApp',deskEmail:'International desk email',routing:'Department / partnership routing note',deskSource:'International desk source',otherSource:'Additional desk source'},
 'Pipeline':{lead:'Lead ID',wave:'Outreach wave',priority:'Priority',status:'Outreach status',last:'Last contacted',next:'Next follow-up',meeting:'Meeting date',details:'Meeting details',closure:'Closure reason',response:'Response / action notes',notes:'Internal notes'}
};
export const labels:Record<string,string>=Object.assign({},...Object.values(sections));
export type Fields=Record<string,string>;
export const dates=['last','next','meeting'];
export const limit=(k:string)=>['name','campus','group'].includes(k)?150:['city','state','locality','priority'].includes(k)?100:['address','website'].includes(k)?500:2000;
export function normalize(s:string){return s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')}
export const campusKey=(f:Fields)=>[f.name,f.city,f.campus,f.locality,f.address].map(x=>normalize(x||'')).join('|');
export type CampusMatch={name:string;fields:string[];review:boolean;id?:string;revision?:number;line?:number;registered?:boolean};
// Shared switchboards, domains and international desks are never identity keys.
export function campusMatch(a:Fields,b:Fields):CampusMatch|undefined{
 const same=(k:string)=>!!normalize(a[k]||'')&&normalize(a[k])===normalize(b[k]||'');
 if(!same('city')||!same('name')&&!same('address'))return;
 const fields=['name','city','campus','locality','address'].filter(same);
 // A shared area without premises information is a hint for independently named providers.
 const brand=(s:string)=>s.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(w=>w.length>1&&!/^(the|hospital|hospitals|health|care|city|centre|center|medical|cancer|healthcare|super|speciality|multispeciality|clinic|and)$/.test(w)&&!normalize(a.city).includes(w))||[];
 const left=brand(a.name),right=brand(b.name);
 const areaOnly=same('address')&&!/\d|\b(?:road|street|plot|block|building|lane|avenue|tower|sector|rd|st)\b/i.test(a.address)&&a.address.split(',').length<=2;
 const separate=areaOnly&&!!a.lead&&!!b.lead&&!same('lead')&&left.length>0&&right.length>0&&!left.some(x=>right.includes(x))&&!same('group')&&!same('campus');
 return {name:b.name,fields,review:same('name')||!separate};
}
export function invalid(f:Fields){
 if(!normalize(f.name||'')||!normalize(f.city||''))return 'Hospital and city required';
 if(new TextEncoder().encode(campusKey(f)).length>2400)return 'Shorten campus address or locality';
 for(const [k,v] of Object.entries(f)){
  if(!Object.hasOwn(labels,k)||typeof v!=='string'||v.length>limit(k)||v.includes('\0'))return `Invalid or long field: ${labels[k]||k}`;
  if(v&&dates.includes(k)&&(!/^\d{4}-\d\d-\d\d$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v))return `${labels[k]}: use YYYY-MM-DD`;
 }
 if(f.status&&!stages.slice(0,-1).includes(f.status))return 'Choose a pipeline status (conversion requires registration)';
 if(f.status==='Not interested'&&!f.closure)return 'Closure reason required';
 if(f.status==='Meeting scheduled'&&(!f.meeting||!f.details))return 'Enter meeting date and details';
 if(JSON.stringify(f).length>16000)return 'Record exceeds 16,000 characters';
 return '';
}
export const addresses=(v='')=>Array.from(new Set(v.match(/[\w.%+-]+@[\w.-]+\.[a-z]{2,}/gi)??[]));
export const page='hospital-outreach';
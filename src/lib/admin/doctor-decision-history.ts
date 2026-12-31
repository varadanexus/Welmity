import {clinicalFields,experience,exception} from './clinical-fields';
type Row=Record<string,any>;
const text=(value:unknown)=>typeof value==='boolean'?value?'Yes':'No':typeof value==='number'||typeof value==='string'?String(value):'';

// Only named business fields leave the server. Never forward raw custody, actor or network keys.
export function decisionChanges(area:string,action:string,snapshot:Row,prior?:Row){
 const changes:{field:string;previous:string;next:string}[]=[];
 const before=snapshot.before??prior,after=snapshot.after??snapshot.claims??snapshot;
 const flatten=(r?:Row):Row=>({...r,...r?.professional,...r?.appointment,...r?.calendar});
 const left=flatten(before),right=flatten(after);
 function add(field:string,old:unknown,value:unknown){
  if(text(old)!==text(value))changes.push({field,previous:text(old)||(before?'Not set':'No previous snapshot'),next:text(value)||'Cleared'});
 }
 if(action==='save'||snapshot.after){
  for(const [key,label] of Object.entries(clinicalFields[area])){
   if(key!=='site'&&key!=='affiliation')add(label,left[key],right[key]);
  }
  add('Status',left.state??left.status,right.state??right.status);
  const repeat=area==='doctor-expertise'?experience:exception;
  for(let i=0;i<Math.max(left.periods?.length||0,right.periods?.length||0);i++){
   for(const [key,label] of Object.entries(repeat))add(`${area==='doctor-expertise'?'Appointment':'Exception'} ${i+1} · ${label}`,left.periods?.[i]?.[key],right.periods?.[i]?.[key]);
  }
 }else if(action==='identity')add('Registration','Submitted','Registered');
 else if(action==='hospital-side'||action==='doctor-side')add(action==='hospital-side'?'Hospital evidence':'Doctor evidence','Outstanding','Recorded');
 else if(action==='professional'||action==='return')add('Professional review',snapshot.previousReview,action==='professional'?'Approved':'Correction requested');
 else if(area==='doctor-expertise')add('Clinical claims',snapshot.previousReview,action==='verify'?'Verified':'Correction requested');
 return changes;
}
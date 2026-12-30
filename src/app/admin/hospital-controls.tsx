'use client';
import {useId,useState} from 'react';
import {specialities} from '../../lib/specialities';
import {numericFields,provenance} from '../../lib/admin/site-fields';
type Row=Record<string,unknown>;
const str=(v:unknown)=>String(v??'');
export const pretty=(k:string)=>k.replaceAll('_',' ').replace(/^./,s=>s.toUpperCase());
export const captions:Record<string,string>={country:'Country',zone:'Time zone',currency:'Currency',branch_name:'Branch name',description:'Hospital description',as_of:'Capacity as of',ends:'First inactive date',registry_key:'Registration number',evidence:'Evidence reference',reason:'Reason for decision',icu_beds:'ICU beds',category:'Representative type',starts:'Start date',name:'Name',provenance:'Record classification',credentials:'Required credential categories',visa_invitations:'Visa assistance',international_payments:'Payment options',critical_care_beds:'Critical care beds',specialty:'Specialties',postal_code:'Postal code',is_primary:'Primary manager',current_link:'Active',permission:'Communication consent',method:'Preferred channel',reference:'Registration number',hospital_id:'Hospital ID',hospital_name:'Hospital',operator:'Operating organization',registration_source:'Registration source'};
const defaults:Record<string,string>={
 IN:'INR Asia/Kolkata',BD:'BDT Asia/Dhaka',NP:'NPR Asia/Kathmandu',LK:'LKR Asia/Colombo',BT:'BTN Asia/Thimphu',PK:'PKR Asia/Karachi',MV:'MVR Indian/Maldives',AE:'AED Asia/Dubai',SA:'SAR Asia/Riyadh',OM:'OMR Asia/Muscat',QA:'QAR Asia/Qatar',KW:'KWD Asia/Kuwait',BH:'BHD Asia/Bahrain',SG:'SGD Asia/Singapore',MY:'MYR Asia/Kuala_Lumpur',TH:'THB Asia/Bangkok',TR:'TRY Europe/Istanbul',GB:'GBP Europe/London',DE:'EUR Europe/Berlin',FR:'EUR Europe/Paris',KE:'KES Africa/Nairobi',NG:'NGN Africa/Lagos',ZA:'ZAR Africa/Johannesburg',TZ:'TZS Africa/Dar_es_Salaam',UG:'UGX Africa/Kampala',ET:'ETB Africa/Addis_Ababa',IQ:'IQD Asia/Baghdad',EG:'EGP Africa/Cairo',JP:'JPY Asia/Tokyo',US:'USD',CA:'CAD',AU:'AUD',ID:'IDR',CN:'CNY Asia/Shanghai',RU:'RUB',BR:'BRL',NZ:'NZD',MM:'MMK Asia/Yangon',AF:'AFN Asia/Kabul',IL:'ILS Asia/Jerusalem',JO:'JOD Asia/Amman',CH:'CHF Europe/Zurich',IT:'EUR Europe/Rome',ES:'EUR',NL:'EUR Europe/Amsterdam',IE:'EUR Europe/Dublin',PH:'PHP Asia/Manila',VN:'VND Asia/Ho_Chi_Minh',KR:'KRW Asia/Seoul'
};
const countries='AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
const display=new Intl.DisplayNames(['en'],{type:'region'});
export const region=(code:string)=>countries.includes(code)?display.of(code)??code:code;
const states:Record<string,string>={
 IN:'Andhra Pradesh|Arunachal Pradesh|Assam|Bihar|Chhattisgarh|Goa|Gujarat|Haryana|Himachal Pradesh|Jharkhand|Karnataka|Kerala|Madhya Pradesh|Maharashtra|Manipur|Meghalaya|Mizoram|Nagaland|Odisha|Punjab|Rajasthan|Sikkim|Tamil Nadu|Telangana|Tripura|Uttar Pradesh|Uttarakhand|West Bengal|Andaman and Nicobar Islands|Chandigarh|Dadra and Nagar Haveli and Daman and Diu|Delhi|Jammu and Kashmir|Ladakh|Lakshadweep|Puducherry',
 AE:'Abu Dhabi|Dubai|Sharjah|Ajman|Umm Al Quwain|Ras Al Khaimah|Fujairah',BD:'Barishal|Chattogram|Dhaka|Khulna|Mymensingh|Rajshahi|Rangpur|Sylhet',AU:'New South Wales|Victoria|Queensland|Western Australia|South Australia|Tasmania|Australian Capital Territory|Northern Territory'};
const options:Record<string,string[]>={
 hospital_type:['Multispecialty','Super specialty','General hospital','Teaching hospital','Single specialty','Day surgery centre','Clinic','Rehabilitation centre','Diagnostic centre'],
 registration_type:['Corporate identity number (CIN)','LLP registration','Trust registration','Society registration','Government order','Company registration','Partnership registration'],
 category:['Administration','Medical director','International desk','Coordinator','Finance','Admissions','Partnerships'],
 country:countries,zone:[...new Set(['Asia/Kolkata',...(Intl.supportedValuesOf?.('timeZone')??[]),...Object.values(defaults).map(x=>x.split(' ')[1]).filter(Boolean)])],
 currency:Intl.supportedValuesOf?.('currency')??['INR','USD','GBP','EUR','AED'],
 designation:['Director','Manager','Coordinator','Head of department','Consultant','Administrator'],
 languages:'English Hindi Telugu Tamil Kannada Malayalam Marathi Bengali Gujarati Punjabi Odia Urdu Arabic French German Russian Spanish Swahili Assamese Nepali Persian Mandarin'.split(' '),
 transportation:['Airport transfer','Local shuttle','Ambulance','Accessible transport','Taxi assistance'],
 international_payments:['Card','Cash','Bank transfer','Insurance','UPI','Payment link','Sponsor billing'],
 other_services:['Care coordination','Diet planning','Companion assistance','Follow-up coordination','Foreign exchange'],
 diagnostics:['MRI','CT','PET-CT','Ultrasound','Digital X-ray','Pathology','Molecular diagnostics'],
 equipment:['Ventilators','ECMO','Dialysis machines','Cath lab','Robotic surgery system'],
 technology:['Telemedicine','Electronic medical records','PACS','Navigation systems'],
 facilities:['Emergency department','ICU','NICU','PICU','Blood bank','Pharmacy','Rehabilitation','Dialysis'],
 supporting_facilities:['Cafeteria','Waiting lounge','Parking','Guest house'],accessibility:['Wheelchair access','Ramps','Accessible washrooms','Lifts'],
 department:specialities.map(s=>s.name),specialty:specialities.map(s=>s.slug),subspecialties:specialities.map(s=>s.name),
};
const binary=['international_department','interpreters','visa_invitations','airport_assistance','accommodation','dietary_support','accessibility_support','emergency','critical_care','ambulance','pharmacy','emergency_facilities','centre_of_excellence'];
const multi=['specialty','subspecialties','languages','transportation','international_payments','other_services','diagnostics','equipment','technology','facilities','supporting_facilities','accessibility'];
const limits:Record<string,number>={name:150,city:100,state:100,description:2000,address:500,website:500,postal_code:32,hospital_type:100,branch_name:150,jurisdiction:100,reason:450,registry_key:120,registration_type:100,department:100,category:100,designation:120,evidence:180,facilities:2000,credentials:1500};
export function basicErrors(d:Row){
 const errors:Record<string,string>={};
 for(const k of ['name','city','description'])if(!str(d[k]).trim())errors[k]='Enter the hospital '+k+'.';
 if(d.country&&!countries.includes(str(d.country)))errors.country='Choose a country from the list.';
 if(d.currency&&!options.currency.includes(str(d.currency)))errors.currency='Select a currency code.';
 if(d.zone)try{new Intl.DateTimeFormat('en',{timeZone:str(d.zone)})}catch{errors.zone='Select a valid time zone.'}
 if(d.website)try{const u=new URL(str(d.website));if(u.protocol!=='https:'||u.username||u.password)throw Error()}catch{errors.website='Use an HTTPS website address.'}
 return errors;
}
function Tags({field,raw,update,disabled}:{field:string;raw:string;update:(v:string)=>void;disabled:boolean}){
 const [term,type]=useState(''),[error,warn]=useState(''),id=useId();
 const selected=raw.split(',').map(v=>v.trim()).filter(Boolean);
 const name=(v:string)=>field==='specialty'?specialities.find(s=>s.slug===v)?.name??v:v;
 function add(){
  const value=term.trim();if(!value)return;
  const item=options[field].find(v=>name(v).toLowerCase()===value.toLowerCase())??value;
  if(field==='specialty'&&!options[field].includes(item))return warn('Choose a catalogue specialty.');
  const next=[...new Set([...selected,item])].join(', ');
  if(next.length>(field==='facilities'?2000:field==='specialty'||field==='subspecialties'?500:600))return warn('Selection is too long.');
  update(next);type('');warn('');
 }
 return <div><div className="hd-line">{selected.map((v,i)=><button key={i} type="button" disabled={disabled} onClick={()=>update(selected.filter((_,j)=>i!==j).join(', '))}>{name(v)} ×</button>)}</div>
 <div className="hd-line"><input aria-label={pretty(field)} list={id} value={term} disabled={disabled} placeholder={field==='specialty'?'Search catalogue':'Search or enter a custom item'} onChange={e=>type(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();add()}}}/><button type="button" disabled={disabled||!term.trim()} onClick={add}>＋ Add</button></div>
 <datalist id={id}>{options[field].map(v=><option key={v} value={name(v)}/>)}</datalist>{error&&<small role="alert">{error}</small>}</div>
}
export function Fields({keys,data,set,disabled=false,errors={},required=[]}:{keys:readonly string[];data:Row;set:(r:Row)=>void;disabled?:boolean;errors?:Record<string,string>;required?:string[]}){
 const id=useId();
 return <div className="hd-grid">{keys.filter(k=>!['slug','treatments','logo_ref','photo_refs','group_name'].includes(k)).map(k=>{
  const num=numericFields.includes(k),v=str(data[k]),unavailable=!!data[k+'_unavailable'],list=k==='state'?states[str(data.country)]?.split('|'):options[k];
  function update(input:string){
   let val=input;
   if(k==='country'||k==='currency')val=input.toUpperCase();
   if(k==='country'&&countries.includes(val)&&val!==data.country){
    const [currency='',zone='']=(defaults[val]??'').split(' ');
    return set({...data,country:val,state:'',zone,currency});
   }
   set({...data,[k]:val});
  }
  const props={id:id+k,disabled,value:v,onChange:(e:{target:{value:string}})=>update(e.target.value),'aria-invalid':!!errors[k]};
  const yes=binary.includes(k),date=['starts','ends','as_of'].includes(k);
  return <div key={k} className="hd-control"><label htmlFor={id+k}>{captions[k]??pretty(k)}{required.includes(k)?' *':' · Optional'}</label>
   {multi.includes(k)?<Tags field={k} raw={v} update={update} disabled={disabled}/>:yes||k==='provenance'?<select {...props}>{(yes?['','Yes','No',...(v&&!['Yes','No'].includes(v)?[v]:[])]:provenance).map(x=><option key={x} value={x}>{x?pretty(x):'Not specified'}</option>)}</select>:
   ['description','address','reason','services','responsibilities'].includes(k)?<textarea {...props} maxLength={limits[k]??(k==='services'?500:600)}/>:
   num?<><input {...props} disabled={disabled||unavailable} type="number" min="0" max="100000" step="1" placeholder={unavailable?'Unavailable':'Not recorded'}/><label><input type="checkbox" disabled={disabled} checked={unavailable} onChange={e=>set({...data,[k]:'',[k+'_unavailable']:e.target.checked})}/> Unavailable</label></>:
   <input {...props} type={date?'date':k==='email'?'email':k==='phone'?'tel':'text'} maxLength={limits[k]??(k==='email'?254:k==='phone'?30:500)} list={list?id+k+'-list':undefined} placeholder={k==='phone'?'+91…':list?'Search or select…':undefined}/>}
   {list&&!multi.includes(k)&&<datalist id={id+k+'-list'}>{list.map(x=><option key={x} value={x}>{k==='country'?region(x):x}</option>)}</datalist>}
   {k==='country'&&countries.includes(v)&&<small>{region(v)}</small>}{errors[k]&&<small role="alert">{errors[k]}</small>}</div>
 })}</div>
}

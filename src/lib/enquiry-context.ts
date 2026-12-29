// Never forward free text, click identifiers, referrers or the full query string.
const campaign:Record<string,string[]>={
 utm_source:['google','bing','newsletter','partner','direct'],utm_medium:['organic','cpc','email','referral','social'],
 utm_campaign:['launch','awareness','international'],utm_content:['header','footer','banner','link'],utm_term:['travel','services','india'],
 'Interface language':['en','ar','fr','bn','ru','sw','es','pt','hi','ur']
};
export function attribution(query:URLSearchParams,locale:string){
 const result:Record<string,string[]>={'Interface language':[locale]};
 for(const [key,allowed] of Object.entries(campaign)){
  if(!key.startsWith('utm_'))continue;
  const values=query.getAll(key);
  if(values.length===1&&allowed.includes(values[0]))result[key]=values;
 }
 return result;
}
export const contextKeys=Object.keys(campaign);
export function contextError(service:string,p:Record<string,string[]>){
 for(const [key,allowed] of Object.entries(campaign))if(p[key]&&(p[key].length!==1||!allowed.includes(p[key][0])))return 'Check the request context.';
 const value=(key:string)=>p[key]?.[0]||'';
 for(const key of ['Number of patients','Number of guests','Number of rooms','Expected duration in nights'])if(value(key)&&! /^[1-9]\d{0,2}$/.test(value(key)))return 'Enter a positive whole number for '+key.toLowerCase()+'.';
 if(service!=='travel'&&service!=='stay')return '';
 const selected=p.Assistance||[];
 if(!selected.length||new Set(selected).size!==selected.length||selected.some(v=>!services.includes(v)))return 'Choose a travel service in the planner.';
 const stay=selected.some(isStay);
 if((service==='stay')!==selected.every(isStay)||!stay&&rooms.some(k=>value(k)))return 'Check your accommodation selection.';
 if(!selected.includes('Interpreter assistance')&&language.some(k=>value(k)))return 'Check interpreter assistance.';
 if(!selected.some(x=>/Airport|transportation|transfers|intercity/.test(x))&&transport.some(k=>value(k)))return 'Check transportation assistance.';
 const arrival=value('Expected arrival date'),departure=value('Expected departure date'),start=value('Check-in date'),end=value('Check-out date');
 const dates=value('Travel dates');
 if(!['Confirmed','Flexible','Undecided'].includes(dates)||dates==='Confirmed'&&(!arrival||!departure)||arrival&&departure&&arrival>departure)return 'Check your travel dates.';
 if(!!start!==!!end||start&&start>=end)return 'Choose both stay dates, with check-out after check-in.';
 const patients=+value('Number of patients'),companions=+value('Number of accompanying persons');
 if(!patients||patients+companions!==+value('Travellers')||selected.includes('Companion assistance')&&!companions)return 'Check the patient and companion counts in the planner.';
 if(value('Number of guests')&&+value('Number of rooms')>+value('Number of guests'))return 'Check the number of rooms and guests.';
 return '';
}
const isStay=(s:string)=>/accommodation|apartments|Guesthouse/.test(s);
export const services=['Medical visa guidance','Flight booking assistance','Airport pickup','Airport drop-off','Hotel accommodation','Serviced apartments','Local transportation','Hospital appointment coordination','Interpreter assistance','Wheelchair assistance','Accessible accommodation','Food and dietary arrangements','Companion assistance','Recovery stay planning','Return journey coordination','Hospital transfers','Rail or intercity travel','Medical transportation','Guesthouse or extended stay'];
export const rooms=['Budget per night','Hotel category','Number of rooms','Proximity to hospital','Kitchen preference','Accessibility requirements','Check-in date','Check-out date','Number of guests','Dietary preferences','Flexible arrival or departure','Additional stay preferences'],language=['Required language','Expected duration','Appointment assistance preference'],transport=['Airport assistance','Hospital transfers','Local travel preference'];
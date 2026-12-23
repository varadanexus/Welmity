// Targets, not claims about supplied assets. Keep originals outside public/.
const folders = {HERO:'hero', CORPORATE:'corporate', SERVICES:'services', TRAVEL:'travel', DESTINATION:'destinations', PARTNERS:'partners', TREATMENT:'treatments', SOCIAL:'social'};
type Group = keyof typeof folders;
export type Slot = `${Group}-${string}`;
type Approval = {classification:'synthetic'|'authentic';rights:string; approved:boolean; published:boolean};
const clearances:Partial<Record<Slot,Approval>> = {
 'HERO-01':{classification:'synthetic',rights:'Owner-directed restoration of existing WELMITY concept for homepage opening only (L14D.5)',approved:true,published:true}
};

// Explicit review list. No item here grants rights or enables production use.
const concepts = new Set<Slot>(['HERO-01']);
export const specialties = ['cardiac-care','cancer-care','orthopaedics','gastroenterology','neurosciences','eye-care','dermatology-aesthetics','rehabilitation','nephrology','urology','dental-care','fertility-care'];
export function treatmentSlot(slug:string):Slot|undefined {
 const index=specialties.indexOf(slug);
 if(index>=0)return `TREATMENT-${String(index+1).padStart(2,'0')}`;
}
const scenes:[Slot,string,string,string,string][] = [
 ['HERO-01','/','Opening','Welmity reception concept with a travertine desk and a garden view','74% 48%'],
 ['HERO-02','/','Approach','Daylit international coordination studio','60% 45%'],
 ['CORPORATE-01','/about','Introduction','Oak and travertine reception hall','60% 55%'],
 ['CORPORATE-02','/about','Governance','Boardroom with a long oak table','50% 55%'],
 ['CORPORATE-03','/','Company','A quiet coordination desk beside a window','58% 50%'],
 ['CORPORATE-04','/contact','Introduction','Private lounge with two teal chairs','50% 60%'],
 ['SERVICES-01','/services','Introduction','Welmity notebook and travel wallet beside a garden window','50% 60%'],
 ['SERVICES-02','/how-it-works','Introduction','Two seats in a specialist consultation room','60% 50%'],
 ['SERVICES-03','/second-opinion','Introduction','Second-opinion preparation desk with closed folders','50% 65%'],
 ['SERVICES-04','/cost-planner','Introduction','Calculator and blank budget worksheet','54% 55%'],
 ['TRAVEL-01','/travel-support','Introduction','International arrivals concourse in morning light','60% 50%'],
 ['TRAVEL-02','/travel-support','Stay','Accessible hotel room with an open garden view','52% 58%'],
 ['DESTINATION-01','/destinations/india','Guide','Contemporary Indian healthcare courtyard','50% 50%'],
 ['DESTINATION-02','/','India','Indian stone colonnade and shaded garden','48% 50%'],
 ['PARTNERS-01','/partners','Introduction','Meeting table prepared for a hospital partnership discussion','50% 55%'],
 ['SOCIAL-01','/','Social preview','WELMITY identity on an ivory architectural background','50% 50%'],
];
const subjects=['Cardiac monitoring equipment','Oncology consultation suite','Orthopaedic joint model','Digestive anatomy model','Neurology teaching model','Ophthalmic slit lamp','Dermatology examination light','Rehabilitation parallel bars','Kidney teaching model','Urology ultrasound console','Dental examination chair','Fertility laboratory microscope'];
specialties.forEach((slug,i)=>scenes.push([treatmentSlot(slug)!,`/treatments/${slug}`,'Library and guide',subjects[i],'50% 50%']));
export const photography = new Map(scenes.map(([id,page,section,alt,focus])=>{
 const base=`/images/welmity/${folders[id.split('-')[0] as Group]}/${id.toLowerCase()}`;
 const social=id==='SOCIAL-01',hero=id==='HERO-01';
 return [id,{id,page,section,alt,focus,desktop:base+'.webp',mobile:base+'-mobile.webp',
   preview:process.env.NODE_ENV==='development' && concepts.has(id),
   width:social?1200:hero?3840:1920,height:social?630:hero?1920:1280,
   mobileWidth:social?1200:960,mobileHeight:social?630:hero?720:960,
   ...(clearances[id]??{classification:'pending',rights:'',approved:false,published:false})}];
}));

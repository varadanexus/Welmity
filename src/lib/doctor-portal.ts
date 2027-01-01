// Shared presentation contract. A page gate grants navigation, never access to a clinical resource.
export const destinations=[
 {id:'home',label:'Home',icon:'grid',gate:'dashboard'},
 {id:'appointments',label:'Appointments',icon:'clock',gate:'affiliations'},
 {id:'patients',label:'My Patients',icon:'heart',gate:'affiliations'},
 {id:'prescriptions',label:'Prescriptions',icon:'file',gate:'affiliations'},
 {id:'schedule',label:'My Schedule',icon:'chart',gate:'affiliations'},
 {id:'affiliations',label:'Hospital Affiliations',icon:'hospital',gate:'affiliations'},
 {id:'profile',label:'My Profile',icon:'doctor',gate:'profile'},
 {id:'notifications',label:'Notifications',icon:'bell',gate:'notifications'},
 {id:'settings',label:'Settings',icon:'shield',gate:'account'}
] as const;
export type PageId=typeof destinations[number]['id'];
const legacy:Record<string,PageId>={dashboard:'home',actions:'home',account:'settings',security:'settings',preferences:'settings',
 qualifications:'profile',specialties:'profile',licences:'profile',public:'profile',credentials:'profile',documents:'profile',
 schedules:'schedule',requests:'affiliations',consultations:'appointments',referrals:'patients',opinions:'patients','follow-up':'patients',messages:'notifications'};
export function destination(id:string){
 const key=Object.hasOwn(legacy,id)?legacy[id]:id;
 return destinations.find(d=>d.id===key)??destinations[0];
}
export const hospitalPage=(id:string)=>id==='affiliations'||id==='schedule';
export type Hours={day:string;start:string;end:string;zone:string;mode:string;minutes:number;from:string|null;until:string|null;status:string};
export type Affiliation={id:string;name:string;status:string;hospital?:string;branch?:string;location?:string;logo?:string;
 designation?:string;department?:string;from?:string;until?:string;hours?:Hours[];more?:boolean};
export type DoctorSession={version:1;binding:string;mode:'test'|'applicant'|'professional'|'restricted';expires:string;name:string;designation?:string;
 reference?:string;pages:PageId[];page:PageId;workspace?:string;scopes:Affiliation[]};
export type Navigate=(page:PageId,workspace?:string)=>void;
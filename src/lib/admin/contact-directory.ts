export const directoryPages=[
 {id:'directory-all',title:'All contacts',scope:'all',icon:'contact-directory',description:'Browse the combined, source-linked directory.'},
 {id:'directory-enquiries',title:'Patient & enquiry contacts',scope:'enquiry',icon:'patients',description:'Non-expired AMITY callback requests; not patient clinical records.'},
 {id:'directory-hospitals',title:'Hospital contacts',scope:'hospital',icon:'hospitals',description:'Hospital masters and active institutional business contacts.'},
 {id:'directory-doctors',title:'Doctor contacts',scope:'doctor',icon:'doctors',description:'Doctor master profiles and available website references.'},
 {id:'directory-staff',title:'Internal staff',scope:'staff',icon:'users',description:'Active administrator accounts; security mobile numbers are excluded.'},
 {id:'directory-duplicates',title:'Duplicate review',scope:'duplicates',icon:'affiliations',description:'Exact shared email or international phone candidates, not automatic identity matches.'},
 {id:'directory-preferences',title:'Preferences & consent',scope:'preferences',icon:'security',description:'Review recorded callback permission and unverified business contact channels.'},
 {id:'directory-settings',title:'Directory settings',scope:'settings',icon:'settings',description:'Source coverage, retention, access restrictions and integration readiness.'},
] as const;
export type DirectoryScope=typeof directoryPages[number]['scope']|'overview';
export const directoryPage=(id:string)=>directoryPages.find(p=>p.id===id);
export const directoryModule=(id:string):DirectoryScope|null=>id==='contact-directory-overview'?'overview':directoryPage(id)?.scope??null;
export type DirectoryRow={key:string;category:'enquiry'|'hospital'|'doctor'|'staff';source:string;name:string;organization:string|null;location:string|null;email:string|null;phone:string|null;website:string|null;method:string|null;consent:string|null;status:string;reference:string;expires:string|null;updated:string|null;duplicate:boolean};
export type DirectoryCounts={total:number;enquiry:number;hospital:number;doctor:number;staff:number;reachable:number;duplicates:number;callback:number};
export const directoryMetrics=[['Directory entries','total'],['Enquiry contacts','enquiry'],['Hospital entries','hospital'],['Doctor profiles','doctor'],['Internal staff','staff'],['Contact details available','reachable'],['Potential duplicate entries','duplicates'],['Open callback requests','callback']] as const;
export const sourceLinks:Record<string,string>={amity:'/admin/workspaces/amity-ai?page=amity-leads','hospital-master':'/admin/workspaces/hospitals?page=hospitals','hospital-business':'/admin/workspaces/hospitals?page=hospital-commercial','doctor-master':'/admin/workspaces/doctors?page=doctors','staff-account':'/admin/workspaces/administration?page=users'};
export function matchingRows(rows:DirectoryRow[],query:string){const q=query.trim().toLowerCase();return q?rows.filter(r=>[r.name,r.organization,r.location,r.email,r.phone,r.reference,r.source,r.status].some(v=>v?.toLowerCase().includes(q))):rows;}

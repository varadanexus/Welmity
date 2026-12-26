import {allowsOperation} from './operation-contract';
import {allowedPage} from './page-policy';
export const canBrowseBusinessLabels=(a:DirectoryActor)=>allowedPage(a,'contact-directory/directory-business')&&allowsOperation(a,'directory-query','business_labels');
export const directoryPages=[
 {id:'directory-all',title:'All contacts',scope:'all',icon:'contact-directory',description:'Search authorized contacts across the directory.'},
 {id:'directory-enquiries',title:'Patient & enquiry contacts',scope:'enquiry',icon:'patients',description:'Non-expired AMITY callback requests; not clinical records.'},
 {id:'directory-hospitals',title:'Hospital contacts',scope:'hospital',icon:'hospitals',description:'Hospital masters and active institutional business contacts.'},
 {id:'directory-doctors',title:'Doctor contacts',scope:'doctor',icon:'doctors',description:'Doctor profiles and website references.'},
 {id:'directory-referrals',title:'Referral partner contacts',scope:'referral',icon:'referrals',description:'Standalone business contacts for referral partnerships, not patient referrals.'},
 {id:'directory-staff',title:'Internal staff',scope:'staff',icon:'users',description:'Active administrators; security mobile numbers are excluded.'},
 {id:'directory-business',title:'Other business contacts',scope:'business',icon:'contact-directory',description:'Authorized standalone business contacts.'},
 {id:'directory-duplicates',title:'Duplicate review',scope:'duplicates',icon:'affiliations',description:'Exact shared email or international phone candidates; never automatic merges.'},
 {id:'directory-preferences',title:'Preferences & consent',scope:'preferences',icon:'security',description:'Review purpose-limited permissions and opt-outs.'},
 {id:'directory-archived',title:'Archived contacts',scope:'archived',icon:'audit',description:'Archived standalone contacts awaiting retention expiry or erasure.'},
 {id:'directory-settings',title:'Directory settings',scope:'settings',icon:'settings',description:'Access, retention and integration readiness.'},
] as const;
export type DirectoryScope=typeof directoryPages[number]['scope']|'overview';
export const directoryPage=(id:string)=>directoryPages.find(p=>p.id===id);
export const directoryModule=(id:string):DirectoryScope|null=>id==='contact-directory-overview'?'overview':directoryPage(id)?.scope??null;
export type DirectoryActor={is_owner:boolean;permissions:string[];must_change_password:boolean};
export const businessRead='directory-business.read',businessWrite='directory-business.write';
export const canAccessDirectory=(a:DirectoryActor,scope:DirectoryScope)=>!a.must_change_password&&(a.is_owner||(a.permissions.includes(businessRead)&&!['enquiry','hospital','doctor','staff'].includes(scope)));
export const canWriteDirectory=(a:DirectoryActor)=>!a.must_change_password&&(a.is_owner||a.permissions.includes(businessRead)&&a.permissions.includes(businessWrite));
export type DirectoryRow={key:string;category:'enquiry'|'hospital'|'doctor'|'staff'|'referral'|'business';source:string;name:string;organization:string|null;location:string|null;email:string|null;phone:string|null;website:string|null;method:string|null;consent:string|null;status:string;reference:string;lead_group?:keyof typeof import('../lead-groups').leadGroups;expires:string|null;updated:string|null;duplicate:boolean;revision?:number|null;permission_at?:string|null;permission_source?:string|null};
export type DirectoryCounts={total:number;enquiry:number;hospital:number;doctor:number;staff:number;referral:number;business:number;reachable:number;duplicates:number;callback:number;optouts:number;archived:number};
export const directoryMetrics=[['Directory entries','total'],['Enquiry contacts','enquiry'],['Hospital entries','hospital'],['Doctor profiles','doctor'],['Internal staff','staff'],['Referral partners','referral'],['Business contacts','business'],['Contact details available','reachable'],['Potential duplicate entries','duplicates'],['Open callback requests','callback'],['Recorded opt-outs','optouts'],['Archived standalone records','archived']] as const;
export const sourceLinks:Record<string,string>={amity:'/admin/workspaces/leads?page=leads-all','hospital-master':'/admin/workspaces/hospitals?page=hospitals','hospital-business':'/admin/workspaces/hospitals?page=hospital-commercial','doctor-master':'/admin/workspaces/doctors?page=doctors','staff-account':'/admin/workspaces/administration?page=users'};
export const pageSize=50;
export const validId=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const plain=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,max:number):string|null=>typeof v==='string'&&v.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(v)?v.trim():null;
export type DirectoryDraft={id:string;revision:number|null;category:'business'|'referral';name:string;organization:string;location:string;email:string;phone:string;method:'none'|'email'|'phone'|'whatsapp';permission:'unknown'|'coordination'|'opt_out';permissionSource:'none'|'direct_request'|'written_confirmation';attested:boolean};
export function validateDirectoryDraft(value:unknown):DirectoryDraft|null{
 if(!plain(value)||Object.keys(value).sort().join(',')!==['id','revision','category','name','organization','location','email','phone','method','permission','permissionSource','attested'].sort().join(','))return null;
 const {id,revision,category,method,permission,permissionSource,attested}=value;
 const name=text(value.name,150),organization=text(value.organization,150),location=text(value.location,100),email=text(value.email,254)?.toLowerCase(),phone=text(value.phone,30)?.replace(/[() .-]/g,'');
 if(!validId(id)||!(revision===null||typeof revision==='number'&&Number.isSafeInteger(revision)&&revision>=0&&revision<2147483647)||!(category==='business'||category==='referral')||name===null||name.length<2||organization===null||location===null||email===undefined||phone===undefined||!email&&!phone)return null;
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||phone&&!/^\+[1-9][0-9]{6,14}$/.test(phone))return null;
 if(!(method==='none'||method==='email'||method==='phone'||method==='whatsapp')||method==='email'&&!email||(method==='phone'||method==='whatsapp')&&!phone)return null;
 if(!(permission==='unknown'||permission==='coordination'||permission==='opt_out')||typeof attested!=='boolean'||!attested)return null;
 if(permission==='coordination'&&(method==='none'||!(permissionSource==='direct_request'||permissionSource==='written_confirmation')))return null;
 if(permission!=='coordination'&&(permissionSource!=='none'||method!=='none'))return null;
 return {id,revision:revision as number|null,category,name,organization,location,email,phone,method,permission,permissionSource:permissionSource as DirectoryDraft['permissionSource'],attested};
}
export function validateDirectoryQuery(v:unknown){if(!plain(v)||Object.keys(v).sort().join(',')!=='module,offset,query'||typeof v.module!=='string')return null;const scope=directoryModule(v.module),q=text(v.query,150);if(!scope||q===null||typeof v.offset!=='number'||!Number.isSafeInteger(v.offset)||v.offset<0||v.offset>1000000||v.offset%pageSize!==0)return null;return {scope,query:q,offset:v.offset};}
export function validateDirectoryRef(v:unknown){if(!plain(v)||Object.keys(v).sort().join(',')!=='id,revision'||!validId(v.id)||typeof v.revision!=='number'||!Number.isSafeInteger(v.revision)||v.revision<0||v.revision>=2147483647)return null;return {id:v.id,revision:v.revision};}

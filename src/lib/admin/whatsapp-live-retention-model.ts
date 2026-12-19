import type {RemovalPreview} from './whatsapp-live-removal-model';
export type RetentionSnapshot={
 ok:true;enforced:false;removal?:RemovalPreview;days:number;revision:number;asOf:string;cutoff:string;total:number;removed?:number;expired:number;inboundCandidates:number;outboundCandidates:number;held:number;lastChanged:string|null;
};
const natural=(v:unknown,max=2147483647):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=max;
const time=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const iso=(v:unknown):v is string=>time(v)&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&new Date(v).toISOString()===v;
export function validRemovalPreview(v:unknown):v is RemovalPreview{
 return record(v)&&typeof v.serverEnabled==='boolean'&&typeof v.maintenanceReady==='boolean'&&typeof v.manualAllowed==='boolean'&&Array.isArray(v.audit)&&v.audit.length<=10&&v.audit.every(a=>record(a)&&iso(a.recordedAt)&&natural(a.revision)&&natural(a.removed,50)&&(a.expected===null||(natural(a.expected)&&a.expected>=a.removed&&a.expected>0)));
}
export function validRetention(v:unknown):v is RetentionSnapshot{
 if(!v||typeof v!=='object')return false;
 const s=v as RetentionSnapshot;
 return s.ok===true&&s.enforced===false&&(s.removal===undefined||validRemovalPreview(s.removal))&&natural(s.days,365)&&s.days>=1&&natural(s.revision)&&time(s.asOf)&&time(s.cutoff)
 &&Date.parse(s.asOf)-Date.parse(s.cutoff)===s.days*86400000
 &&(s.removed===undefined||natural(s.removed))&&natural(s.total)&&natural(s.expired)&&natural(s.inboundCandidates)&&natural(s.outboundCandidates)&&natural(s.held)&&s.expired<=s.total
 &&s.inboundCandidates+s.outboundCandidates+s.held===s.expired
 &&(s.lastChanged===null||time(s.lastChanged));
}
export function parseRetentionDays(s:string):number|null{
 if(!/^\d{1,3}$/.test(s))return null;
 const n=Number(s);return n>=1&&n<=365?n:null;
}

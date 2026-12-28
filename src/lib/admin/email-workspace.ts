import {communicationActions,permitsCommunication,type CommunicationAction} from './communication-access';
import {outboundPages} from './outbound';

export const emailPages=[
 {id:'email-inbox',title:'Inbox',icon:'email',group:'Mailbox',mode:'inbox'},
 {id:'email-compose',title:'Compose',icon:'email',group:'Mailbox',mode:'compose'},
 {id:'email-sent',title:'Sent',icon:'email',group:'Mailbox',mode:'sent'},
 {id:'email-drafts',title:'Drafts',icon:'email',group:'Mailbox',mode:'drafts'},
 {id:'email-scheduled',title:'Scheduled',icon:'schedules',group:'Mailbox',mode:'scheduled'},
 {id:'email-starred',title:'Starred',icon:'email',group:'Mailbox',mode:'starred'},
 {id:'email-archive',title:'Archive',icon:'audit',group:'Mailbox',mode:'archive'},
 {id:'email-trash',title:'Trash',icon:'audit',group:'Mailbox',mode:'trash'},
 {id:'email-templates',title:'Templates',icon:'cms',group:'Configuration',mode:'templates'},
 {id:'email-delivery',title:'Delivery history',icon:'audit',group:'Monitoring',mode:'delivery'},
 {id:'email-accounts',title:'Email accounts',icon:'users',group:'Configuration',mode:'accounts'},
 {id:'email-settings',title:'Settings',icon:'settings',group:'Configuration',mode:'settings'},
 ...outboundPages,
] as const;
export type EmailMode=typeof emailPages[number]['mode']|'overview';
export const emailPage=(id:string)=>emailPages.find(p=>p.id===id);
export const emailModule=(id:string):EmailMode|null=>id==='email-overview'?'overview':emailPage(id)?.mode==='outbound'?null:emailPage(id)?.mode??null;
// Owner-only mailbox administration/provider operations use this guard.
// Delegated page visibility is resolved by the shared communication registry.
export const canAccessEmail=(a:{is_owner:boolean;must_change_password:boolean})=>a.is_owner&&!a.must_change_password;
export function canAccessEmailPage(a:{is_owner:boolean;must_change_password:boolean;qa_account?:boolean;permissions:readonly string[]},page:string){
 if(a.must_change_password||a.qa_account)return false;
 if(a.is_owner)return true;
 return (Object.keys(communicationActions) as CommunicationAction[]).some(k=>communicationActions[k][0]===page&&permitsCommunication(a,k));
}
export type EmailAccount={id:string;address:string;label:string;signature:string;active:boolean;revision:number};
export type EmailItem={id:string;kind:'draft'|'template';mailbox_id:string|null;recipient:string;subject:string;body:string;state:'draft'|'planned'|'archived';planned_at:string|null;starred:boolean;revision:number;updated_at:string;expires_at:string};
export type EmailDraft={id:string;revision:number|null;kind:'draft'|'template';mailboxId:string|null;recipient:string;subject:string;body:string;state:'draft'|'planned'|'archived';plannedAt:string|null;starred:boolean};
export type AccountDraft={id:string;revision:number|null;address:string;label:string;signature:string;active:boolean};
export type EmailCounts={drafts:number;planned:number;starred:number;archived:number;templates:number;accounts:number;activeAccounts:number};
export const emailMetrics=[['Saved drafts','drafts'],['Unsubmitted plans','planned'],['Starred drafts','starred'],['Archived records','archived'],['Templates','templates'],['Registered mailboxes','accounts'],['Active mailboxes','activeAccounts']] as const;
const plain=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,keys:string[])=>Object.keys(x).sort().join(',')===keys.sort().join(',');
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const rev=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<2147483647;
const txt=(x:unknown,max:number,multi=false):string|null=>typeof x==='string'&&x.length<=max&&!(multi?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(x)?x.trim():null;
const address=(x:unknown)=>typeof x==='string'&&x.length<=254&&/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(x);
export function validateEmailDraft(v:unknown):EmailDraft|null{
 if(!plain(v)||!exact(v,['id','revision','kind','mailboxId','recipient','subject','body','state','plannedAt','starred']))return null;
 const {id,revision,kind,mailboxId,state,plannedAt,starred}=v;
 const recipient=txt(v.recipient,254),subject=txt(v.subject,200),body=txt(v.body,6000,true);
 if(!uuid(id)||!(revision===null||rev(revision))||!(kind==='draft'||kind==='template')||recipient===null||subject===null||!subject||body===null||typeof starred!=='boolean'||!(state==='draft'||state==='planned'||state==='archived'))return null;
 if(revision===null&&state==='archived')return null;
 if(kind==='template'){if(mailboxId!==null||recipient!==''||state==='planned'||plannedAt!==null||starred)return null;}
 else if(!uuid(mailboxId)||recipient!==''&&!address(recipient))return null;
 if(state==='planned'){if(!recipient||!body||typeof plannedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(plannedAt)||!Number.isFinite(Date.parse(plannedAt))||new Date(plannedAt).toISOString()!==plannedAt)return null;}
 else if(plannedAt!==null)return null;
 return {id,revision,kind,mailboxId:mailboxId as string|null,recipient:recipient.toLowerCase(),subject,body,state,plannedAt:plannedAt as string|null,starred};
}
export function validateEmailAccount(v:unknown):AccountDraft|null{
 if(!plain(v)||!exact(v,['id','revision','address','label','signature','active']))return null;
 const label=txt(v.label,100),signature=txt(v.signature,1000,true),email=txt(v.address,254)?.toLowerCase();
 if(!uuid(v.id)||!(v.revision===null||rev(v.revision))||!email||!address(email)||!/@(?:welmity\.com|varadanexus\.com)$/.test(email)||!label||signature===null||typeof v.active!=='boolean')return null;
 return {id:v.id,revision:v.revision,address:email,label,signature,active:v.active};
}
export function validateEmailRef(v:unknown){return plain(v)&&exact(v,['id','revision'])&&uuid(v.id)&&rev(v.revision)?{id:v.id,revision:v.revision}:null;}
export function validateEmailQuery(v:unknown){if(!plain(v)||!exact(v,['module','query','offset'])||typeof v.module!=='string')return null;const mode=emailModule(v.module),query=txt(v.query,120),offset=v.offset;if(!mode||query===null||typeof offset!=='number'||!Number.isSafeInteger(offset)||offset<0||offset>10000||offset%50!==0)return null;return {mode,query,offset};}

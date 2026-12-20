export const messagingKeys=['master_enabled','inbound_enabled','outbound_enabled','freeform_enabled','template_enabled','inbound_attachments_enabled','outbound_attachments_enabled'] as const;
export const limitKeys=['daily_limit_enabled','recipient_limit_enabled','budget_enabled'] as const;
export type Settings=Record<typeof messagingKeys[number]|typeof limitKeys[number],boolean>&{daily_limit:number;recipient_daily_limit:number};
export type Release=Settings&{revision:number;real_contacts_enabled:boolean};
export const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
export function validSettings(v:unknown):v is Settings{
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 const s=v as Settings;
 return Object.keys(s).length===12&&[...messagingKeys,...limitKeys].every(k=>Object.hasOwn(s,k)&&typeof s[k]==='boolean')&&
 integer(s.daily_limit,1,100000)&&integer(s.recipient_daily_limit,1,10000)&&
 (!s.daily_limit_enabled||!s.recipient_limit_enabled||s.recipient_daily_limit<=s.daily_limit);
}
export type Feature='inbound'|'outbound'|'freeform'|'template'|'inboundMedia'|'outboundMedia';
export const featureNames:Record<Feature,string>={inbound:'Inbound messaging',outbound:'Outbound messaging',freeform:'Free-form messaging',template:'Template messaging',inboundMedia:'Inbound attachments',outboundMedia:'Outbound attachments'};
export const deploymentDisabled='Disabled by deployment configuration';
export function dailyRestrictions(c:Settings,global:number,recipient:number){
 return [c.daily_limit_enabled&&global>=c.daily_limit?`Global daily dispatch limit reached (${global}/${c.daily_limit}).`:null,
 c.recipient_limit_enabled&&recipient>=c.recipient_daily_limit?`Recipient daily dispatch limit reached (${recipient}/${c.recipient_daily_limit}).`:null].filter((v):v is string=>v!==null);
}
export function budgetRestriction(b:{cap:number|null;used:number|null;freeform:number|null;template:number|null},enabled:boolean,type:'freeform'|'template'){
 if(b[type]===null||b.cap===null||b.used===null)return 'Monthly cost estimates are not configured.';
 if(!enabled)return null;
 if(b.cap===0)return 'Monthly messaging budget is paused.';
 return b.used+b[type]!>b.cap?'Monthly messaging budget exhausted.':null;
}
export function receiptNotice(status:string|null|undefined){
 return status==='delivered'||status==='read'?null:
 status==='failed'||status==='undelivered'?'Provider reported that this message could not be delivered.':
 'Message accepted by provider. Delivery confirmation pending.';
}
export function correlatedReceiptNotice(pending:{requestId:string;status:string|null},receipt:{requestId:string;status:string|null}|null|undefined){
 return receiptNotice(receipt?.requestId===pending.requestId?receipt.status:pending.status);
}
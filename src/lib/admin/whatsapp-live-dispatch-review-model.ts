export const reviewReasons=['awaiting_evidence','missing_provider_reference','investigation_required'] as const;
export type ReviewReason=typeof reviewReasons[number];
export const reasonLabels:Record<ReviewReason,string>={awaiting_evidence:'Awaiting provider evidence',missing_provider_reference:'Missing provider reference',investigation_required:'Investigation required'};
const isUuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const isVersion=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(v)&&Number.isFinite(Date.parse(v));
const isRef=(v:unknown):v is string=>typeof v==='string'&&/^WA-LIVE-[0-9A-F]{12}$/.test(v);
const isOutcome=(v:unknown):v is 'reserved'|'uncertain'=>v==='reserved'||v==='uncertain';
const isReason=(v:unknown):v is ReviewReason=>reviewReasons.some(x=>x===v);
const isObject=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export type ReviewRequest={requestId:string;outcome:'reserved'|'uncertain';version:string;reason:ReviewReason};
export function validDispatchReview(v:unknown):v is ReviewRequest{return isObject(v)&&isUuid(v.requestId)&&isOutcome(v.outcome)&&isVersion(v.version)&&isReason(v.reason);}
export type ReviewItem=Omit<ReviewRequest,'reason'>&{reference:string;messageType:'template'|'freeform';purpose:string;hasProviderReference:boolean;correlated:boolean;providerStatus:string|null;reviewable:boolean;reviewReason:ReviewReason|null};
export type ReviewAudit={id:string;requestId:string;reference:string;outcome:'reserved'|'uncertain';reason:ReviewReason;reviewedAt:string;currentOutcome:'reserved'|'uncertain'|'accepted'|'failed'};
export type CallbackAudit={id:string;requestId:string;reference:string;status:string;recordedAt:string;currentOutcome:'reserved'|'uncertain'|'accepted'|'failed'};
export type ReviewSnapshot={ok:true;items:ReviewItem[];hasMore:boolean;audit:ReviewAudit[];callbackAudit:CallbackAudit[]};
export function validReviewSnapshot(v:unknown):v is ReviewSnapshot{
 if(!isObject(v)||v.ok!==true||typeof v.hasMore!=='boolean'||!Array.isArray(v.items)||v.items.length>100||!Array.isArray(v.audit)||v.audit.length>20||!Array.isArray(v.callbackAudit)||v.callbackAudit.length>20)return false;
 return v.items.every(x=>isObject(x)&&isUuid(x.requestId)&&isRef(x.reference)&&isOutcome(x.outcome)&&isVersion(x.version)&&(x.messageType==='template'||x.messageType==='freeform')&&['enquiry_acknowledgement','callback_coordination','appointment_coordination','travel_coordination','partner_coordination','customer_service','approved_template'].some(p=>p===x.purpose)&&typeof x.hasProviderReference==='boolean'&&typeof x.correlated==='boolean'&&(x.providerStatus===null||['accepted','queued','sending','sent','delivered','read','failed','undelivered'].some(p=>p===x.providerStatus))&&typeof x.reviewable==='boolean'&&(x.reviewReason===null||isReason(x.reviewReason)))&&
 new Set(v.items.map(x=>x.requestId)).size===v.items.length&&
 v.callbackAudit.every(x=>isObject(x)&&isUuid(x.id)&&isUuid(x.requestId)&&isRef(x.reference)&&['accepted','queued','sending','sent','delivered','read','failed','undelivered'].some(p=>p===x.status)&&typeof x.recordedAt==='string'&&Number.isFinite(Date.parse(x.recordedAt))&&(isOutcome(x.currentOutcome)||x.currentOutcome==='accepted'||x.currentOutcome==='failed'))&&
 v.audit.every(x=>isObject(x)&&isUuid(x.id)&&isUuid(x.requestId)&&isRef(x.reference)&&isOutcome(x.outcome)&&isReason(x.reason)&&typeof x.reviewedAt==='string'&&Number.isFinite(Date.parse(x.reviewedAt))&&(isOutcome(x.currentOutcome)||x.currentOutcome==='accepted'||x.currentOutcome==='failed'));
}

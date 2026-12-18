import type {OperationalPurpose} from './whatsapp-operations-types';
export const checkOutcomes=['approved','received','pending','rejected','paused','disabled','not_submitted','unknown','unauthorized','not_found','rate_limited','provider_error','unavailable','invalid_response','account_mismatch','template_mismatch','invalidated'] as const;
export type CheckOutcome=typeof checkOutcomes[number];
export const checkCategories=['utility','authentication','marketing','unknown'] as const;
export type CheckCategory=typeof checkCategories[number];
export const checkContentKinds=['text','other','unknown'] as const;
export type CheckContentKind=typeof checkContentKinds[number];
export type CheckResult={outcome:CheckOutcome;category:CheckCategory;contentKind:CheckContentKind};
export const checkStates=['not_mapped','not_checked','checking','interrupted','stale','blocked','approved_metadata'] as const;
export type CheckState=typeof checkStates[number];
export type CheckRow={purpose:OperationalPurpose;mapped:boolean;sid_suffix:string|null;revision:number;state:CheckState;outcome:CheckOutcome|null;category:CheckCategory|null;contentKind:CheckContentKind|null;checkedAt:string|null;attemptAt:string|null;canCheck:boolean};
export type CheckSnapshot={available:boolean;enabled:boolean;configured:boolean;preparationOpen:boolean;liveEnabled:false;releaseEligible:false;remaining:number|null;cooldown:boolean;rows:CheckRow[]};
export function checkResult(v:unknown):v is CheckResult{
 if(!v||typeof v!=='object')return false;
 const r=v as Record<string,unknown>;
 return checkOutcomes.some(s=>s===r.outcome)&&checkCategories.some(s=>s===r.category)&&checkContentKinds.some(s=>s===r.contentKind);
}
export function metadataCandidate(r:CheckResult){return r.outcome==='approved'&&r.category==='utility'&&r.contentKind==='text'}

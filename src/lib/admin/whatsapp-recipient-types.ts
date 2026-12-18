export const recipientCategories=['patient','partner','general'] as const;
export type RecipientCategory=typeof recipientCategories[number];
export const recipientConsentStates=['not_recorded','granted','declined','withdrawn'] as const;
export type RecipientConsent=typeof recipientConsentStates[number];
export type RecipientConsentChange=Exclude<RecipientConsent,'not_recorded'>;
export const recipientConsentLabels:Record<RecipientConsent,string>={not_recorded:'Not recorded',granted:'Granted (rehearsal)',declined:'Declined (rehearsal)',withdrawn:'Withdrawn (rehearsal)'};
export function recipientCategory(v:unknown):v is RecipientCategory{return typeof v==='string'&&recipientCategories.some(k=>k===v)}
export function recipientConsentTransitions(s:RecipientConsent):RecipientConsentChange[]{
 switch(s){case 'not_recorded':return ['granted','declined'];case 'granted':return ['withdrawn'];case 'declined':case 'withdrawn':return ['granted'];default:return [];}
}
export type OperationalRecipient={id:string;reference:string;category:RecipientCategory;phone_suffix:string;archived:boolean;consent_state:RecipientConsent;revision:number;created_at:string;updated_at:string};
export type OperationalConsentEvent={id:string;reference:string;previous_state:RecipientConsent;state:RecipientConsentChange;revision:number;created_at:string};
export type RecipientSnapshot={available:boolean;preparationOpen:boolean;rehearsalEnabled:boolean;keyStatus:'missing'|'invalid'|'ready'|'mismatch';realContactsEnabled:false;liveEnabled:false;recipients:OperationalRecipient[];events:OperationalConsentEvent[]};

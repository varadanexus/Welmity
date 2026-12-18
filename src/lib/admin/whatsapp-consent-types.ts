export type RecordedConsent='granted'|'declined'|'withdrawn';
export type ConsentState=RecordedConsent|'not_recorded';
export const consentStates=['not_recorded','granted','declined','withdrawn'] as const;
export const consentLabels:Record<ConsentState,string>={not_recorded:'Not recorded',granted:'Granted (test)',declined:'Declined (test)',withdrawn:'Withdrawn (test)'};
export function consentTransitions(s:ConsentState):RecordedConsent[]{switch(s){case 'not_recorded':return ['granted','declined'];case 'granted':return ['withdrawn'];case 'declined':case 'withdrawn':return ['granted'];default:return [];}}
export type ConsentContact={id:string;test_reference:string;category:string;state:ConsentState;revision:number;updated_at:string|null};
export type ConsentEvent={id:string;contact_id:string;test_reference:string;previous_state:RecordedConsent|null;state:RecordedConsent;revision:number;created_at:string};
export type ConsentSnapshot={available:boolean;contacts:ConsentContact[];events:ConsentEvent[];counts:Record<ConsentState|'total',number>|null;liveDeliveryEnabled:false};

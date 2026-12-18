import type {OperationalPurpose} from './whatsapp-operations-types';
export const rehearsalOutcomes=['accepted','rejected','uncertain'] as const;
export type RehearsalOutcome=typeof rehearsalOutcomes[number];
export const rehearsalOutcomeLabels:Record<RehearsalOutcome,string>={accepted:'Simulated acceptance',rejected:'Simulated rejection',uncertain:'Simulated unknown result'};
export type DispatchRequest={action:'whatsapp-dispatch-rehearse';requestId:string;recipientId:string;recipientRevision:number;policyRevision:number;purpose:OperationalPurpose;outcome:RehearsalOutcome;confirmFixtureOnly:true};
export type DispatchRecord={requestId:string;recipientId:string;recipientReference:string;recipientRevision:number;policyRevision:number;purpose:OperationalPurpose;outcome:RehearsalOutcome;createdAt:string;day:string};
export type DispatchRecipient={id:string;reference:string;category:string;revision:number;usedToday:number};
export type DispatchSnapshot={available:boolean;rehearsalEnabled:boolean;preparationOpen:boolean;keyReady:boolean;securityRehearsed:boolean;liveEnabled:false;providerRequests:0;policyRevision:number|null;dailyLimit:number;recipientLimit:number;usedToday:number;total:number;lifetimeLimit:number;day:string|null;recipients:DispatchRecipient[];records:DispatchRecord[]};
export type DispatchResult={record:DispatchRecord;replay:boolean;providerRequests:0;liveEnabled:false};
export function rehearsalOutcome(v:unknown):v is RehearsalOutcome{return typeof v==='string'&&rehearsalOutcomes.some(o=>o===v)}

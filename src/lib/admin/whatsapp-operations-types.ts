export const operationalPurposeList=[
 {key:'enquiry_acknowledgement',title:'Enquiry acknowledgement',description:'Acknowledge a requested coordination enquiry.'},
 {key:'callback_coordination',title:'Callback coordination',description:'Coordinate a requested callback without collecting clinical details.'},
 {key:'appointment_coordination',title:'Appointment coordination',description:'Coordinate an appointment without sensitive clinical information.'},
 {key:'travel_coordination',title:'Travel coordination',description:'Coordinate requested travel logistics.'},
 {key:'partner_coordination',title:'Partner coordination',description:'Coordinate an existing business-partner request.'}
] as const;
export type OperationalPurpose=typeof operationalPurposeList[number]['key'];
export type PreparationMode='locked'|'preparation';
export type OperationsPolicy={mode:PreparationMode;planned_daily_limit:number;planned_recipient_limit:number;revision:number;updated_at:string|null};
export type OperationalTemplate={purpose:OperationalPurpose;mapped:boolean;sid_suffix:string|null;revision:number;updated_at:string|null};
export type OperationsSnapshot={available:boolean;policy:OperationsPolicy|null;templates:OperationalTemplate[];liveEnabled:false;incomingEnabled:false;realContactsEnabled:false;transportReady:false;otpTemplateSeparated:boolean};
export function operationalPurpose(v:unknown):v is OperationalPurpose{return typeof v==='string'&&operationalPurposeList.some(p=>p.key===v)}
export function validPlannedLimits(daily:unknown,recipient:unknown):boolean{
 return typeof daily==='number'&&Number.isSafeInteger(daily)&&daily>=0&&daily<=25&&typeof recipient==='number'&&Number.isSafeInteger(recipient)&&recipient>=1&&recipient<=3&&(daily===0||recipient<=daily);
}

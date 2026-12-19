export const REMOVAL_CONFIRMATION='REMOVE EXPIRED CONTENT';
export const REMOVAL_LIMIT=50;
export type RemovalAudit={recordedAt:string;revision:number;removed:number;expected:number|null};
export type RemovalPreview={serverEnabled:boolean;maintenanceReady:boolean;manualAllowed:boolean;audit:RemovalAudit[]};
const natural=(v:unknown,max=2147483647):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=max;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const iso=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export function validRemovalRequest(v:unknown):v is {requestId:string;revision:number;cutoff:string;expected:number;confirmation:string}{
 return record(v)&&typeof v.requestId==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v.requestId)
 &&natural(v.revision)&&iso(v.cutoff)&&natural(v.expected)&&v.expected>0&&v.confirmation===REMOVAL_CONFIRMATION;
}
export function canExecuteRemoval(preview:RemovalPreview|undefined,expected:number,asOf:string,confirmation:string,now=Date.now()){
 const age=now-Date.parse(asOf);
 return !!preview&&preview.serverEnabled&&preview.maintenanceReady&&preview.manualAllowed&&natural(expected)&&expected>0&&age>=0&&age<9*60000&&confirmation===REMOVAL_CONFIRMATION;
}

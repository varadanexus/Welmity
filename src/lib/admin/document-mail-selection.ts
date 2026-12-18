// No credentials or browser-provided provider paths are accepted.
export const OUTGOING_MAX_FILES=3, OUTGOING_MAX_BYTES=6*1024*1024;
export type DriveMailSelection={id:string;revision:string};
export function validateDriveMailSelection(value:unknown):DriveMailSelection[]|null{
 if(!Array.isArray(value)||value.length<1||value.length>OUTGOING_MAX_FILES)return null;
 const seen=new Set<string>();const result:DriveMailSelection[]=[];
 for(const entry of value){if(!entry||typeof entry!=='object'||Array.isArray(entry)||Object.keys(entry).sort().join(',')!=='id,revision'||typeof entry.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry.id)||typeof entry.revision!=='string'||!/^[a-f0-9]{64}$/.test(entry.revision)||seen.has(entry.id.toLowerCase()))return null;seen.add(entry.id.toLowerCase());result.push({id:entry.id,revision:entry.revision});}return result;
}
export function outgoingSizeAllowed(sizes:number[]){return sizes.length>0&&sizes.length<=OUTGOING_MAX_FILES&&sizes.every(n=>Number.isSafeInteger(n)&&n>0&&n<=2097152)&&sizes.reduce((a,b)=>a+b,0)<=OUTGOING_MAX_BYTES;}

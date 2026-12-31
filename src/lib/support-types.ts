export const formats:Record<string,string>={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',pdf:'application/pdf',doc:'application/msword',xls:'application/vnd.ms-excel',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
export const limit=2097152;
export function mimeFor(name:string){
 if(!/^[\p{L}\p{N}][\p{L}\p{N} _().-]{0,112}\.(?:jpe?g|png|webp|pdf|docx?|xlsx?)$/iu.test(name)||/\.\.|\.(exe|js|vbs|bat|cmd|com|scr|ps1|hta|html|svg|php|msi|dll|sh|docm|xlsm)\./i.test(name))throw Error('Use a simple supported filename.');
 return formats[name.split('.').pop()!.toLowerCase()];
}
export type SupportFile={id:string;name:string;bytes:number;mime:string;uploaded:string|null;author:string;digest:string};
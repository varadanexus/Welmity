export function formattedMail(text:string):string;
export const LOCAL_MAIL_MAX_BYTES:number,MAIL_FILE_MAX_BYTES:number,MAIL_TOTAL_MAX_BYTES:number,MAIL_MAX_FILES:number;
export function mailFileMime(name:string):string|null;
export function combinedMailFilesAllowed(drive:{name:string;size_bytes:number}[],local:{name:string;size:number}[]):boolean;

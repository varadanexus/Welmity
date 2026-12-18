// Shared deterministic formatting: only fixed tags, no arbitrary HTML, URLs or attributes.
export function formattedMail(text){
 const escape=(v)=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const token=/\*\*([^*\r\n]+)\*\*|__([^_\r\n]+)__|\+\+([^+\r\n]+)\+\+/g;
 let out='',at=0;for(const m of text.matchAll(token)){const i=m.index;out+=escape(text.slice(at,i));const tag=m[1]!==undefined?'strong':m[2]!==undefined?'em':'u';out+='<'+tag+'>'+escape(m[1]??m[2]??m[3])+'</'+tag+'>';at=i+m[0].length;}
 return '<div>'+ (out+escape(text.slice(at))).replace(/\r\n|\r|\n/g,'<br>')+'</div>';
}
export const LOCAL_MAIL_MAX_BYTES=3*1024*1024;
export const MAIL_FILE_MAX_BYTES=2*1024*1024;
export const MAIL_TOTAL_MAX_BYTES=6*1024*1024;
export const MAIL_MAX_FILES=3;
export function mailFileMime(name){if(!/^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,119}$/.test(name)||name.includes('..'))return null;return /\.pdf$/i.test(name)?'application/pdf':/\.png$/i.test(name)?'image/png':/\.jpe?g$/i.test(name)?'image/jpeg':null;}
export function combinedMailFilesAllowed(drive,local){const all=[...drive.map(x=>({name:x.name,size:x.size_bytes})),...local];return all.length<=MAIL_MAX_FILES&&all.every(x=>mailFileMime(x.name)&&Number.isSafeInteger(x.size)&&x.size>0&&x.size<=MAIL_FILE_MAX_BYTES)&&new Set(all.map(x=>x.name.toLowerCase())).size===all.length&&local.reduce((s,x)=>s+x.size,0)<=LOCAL_MAIL_MAX_BYTES&&all.reduce((s,x)=>s+x.size,0)<=MAIL_TOTAL_MAX_BYTES;}

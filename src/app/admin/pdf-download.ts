// Warn before requesting bytes. The original is deliberately not sanitized.
export function confirmOriginal(mime:unknown,name:unknown){
 if(mime!=='application/pdf'&&!/\.pdf$/i.test(String(name)))return true;
 return window.confirm('Download the original PDF? It may contain scripts or attachments that the EMS preview does not run. Only open trusted files and keep scripts disabled.');
}

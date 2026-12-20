export const WHATSAPP_ATTACHMENT_MAX=4*1024*1024;

export function whatsappAttachmentUrl(id:string,conversationId?:string){
 return '/api/welmity-whatsapp-live?view=attachment&attachmentId='+encodeURIComponent(id)+(conversationId?'&conversationId='+encodeURIComponent(conversationId):'');
}

// Only request bytes from the existing owner-only attachment endpoint.
export async function fetchWhatsAppPdf(id:string,signal:AbortSignal,request=fetch,conversationId?:string){
 const response=await request(whatsappAttachmentUrl(id,conversationId),{
  credentials:'same-origin',cache:'no-store',redirect:'error',signal
 });
 if(!response.ok||response.headers.get('content-type')!=='application/pdf')throw Error('PDF unavailable.');
 const blob=await response.blob();
 if(blob.size<5||blob.size>WHATSAPP_ATTACHMENT_MAX||await blob.slice(0,5).text()!=='%PDF-')throw Error('Invalid PDF.');
 signal.throwIfAborted();
 return blob;
}
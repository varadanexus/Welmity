'use client';
import CommandIcon from './command-icons';
import {useEffect,useState} from 'react';
import {whatsappAttachmentUrl} from '../../lib/admin/whatsapp-attachment-preview';
import WhatsAppPdfPreviewModal from './whatsapp-pdf-preview-modal';
export type Attachment={id:string;filename?:string;mime:string;size:number|null;state:'pending'|'working'|'ready'|'failed'|'unsupported'|'removed';retryable:boolean};
const endpoint='/api/welmity-whatsapp-live';
const imageTypes=['image/jpeg','image/png','image/webp'];
export function AttachmentCards({items,disabled=false,previewBlocked=false,conversationId,scoped}:{items?:Attachment[];disabled?:boolean;previewBlocked?:boolean;conversationId?:string;scoped?:{download?:(id:string)=>void}}){
 const [preview,setPreview]=useState<string|null>(null);
 const [pdf,setPdf]=useState<string|null>(null);
 const [retrying,setRetrying]=useState<string|null>(null);
 const [notice,setNotice]=useState('');
 const pdfAvailable=!previewBlocked&&items?.some(a=>a.id===pdf&&a.state==='ready'&&a.mime==='application/pdf');
 useEffect(()=>{if(pdf&&!pdfAvailable)setPdf(null);},[pdf,pdfAvailable]);
 async function retry(id:string){
  if(retrying||disabled)return;
  setRetrying(id);setNotice('');
  try{
   const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'retry_attachment',attachmentId:id})});
   setNotice(r.ok?'Storage retry requested. Updates will appear automatically.':'Retry unavailable. Refresh the inbox.');
  }catch{setNotice('Retry could not be confirmed. Check the attachment status before retrying.');}
  finally{setRetrying(null);}
 }
 if(!items?.length)return null;
 return <div className="wli-attachments">{items.map(a=>{
   const url=scoped?'':whatsappAttachmentUrl(a.id,conversationId);
  const image=imageTypes.includes(a.mime);
  return <section key={a.id} className="wli-attachment">
   <strong>{a.state==='removed'?'Expired or removed attachment':image?'Image attachment':a.mime==='application/pdf'?'PDF document':'File attachment'}</strong>
   {a.size&&a.state!=='removed'?<small>{Math.ceil(a.size/1024)} KB</small>:null}
   {scoped?<div className="wli-attachment-actions">{scoped.download&&<button type="button" disabled={disabled} onClick={()=>scoped.download?.(a.id)}><CommandIcon name="wa-download" size={16}/>Download</button>}</div>:a.state==='ready'?<>
    <small>{a.filename}</small>
    {!disabled&&!previewBlocked&&a.mime.startsWith('audio/')&&<audio controls preload="none" src={url+'&preview=1'}/>}
    {!disabled&&!previewBlocked&&a.mime==='video/mp4'&&<video controls playsInline preload="none" src={url+'&preview=1'}/>}
    {image&&preview===a.id&&
     /* eslint-disable-next-line @next/next/no-img-element */
      <img src={url+'&preview=1'} alt="WhatsApp attachment" loading="lazy" referrerPolicy="no-referrer"/>}
    <div className="wli-attachment-actions">
     {image&&<button type="button" title="Image preview" aria-expanded={preview===a.id} disabled={disabled} onClick={()=>setPreview(preview===a.id?null:a.id)}><CommandIcon name="wa-view" size={16}/>{preview===a.id?'Hide image':'View image'}</button>}
     {a.mime==='application/pdf'&&<button type="button" title="Preview PDF" disabled={disabled} onClick={()=>setPdf(a.id)}><CommandIcon name="wa-view" size={16}/>Preview</button>}
     {!disabled&&<a href={url} title="Download attachment" download><CommandIcon name="wa-download" size={16}/>Download</a>}
    </div>
     {a.mime==='application/pdf'&&pdf===a.id&&pdfAvailable&&<WhatsAppPdfPreviewModal id={a.id} conversationId={conversationId} onClose={()=>setPdf(null)}/>}
   </>:<small>{a.state==='unsupported'?'Unsupported file type or size':a.state==='removed'?'Content unavailable under retention policy':a.state==='failed'?'Storage interrupted':a.state==='working'?'Storing securely…':'Waiting for secure storage'}</small>}
   {!scoped&&a.state!=='removed'&&a.retryable&&a.state!=='ready'&&<button type="button" disabled={disabled||!!retrying} onClick={()=>void retry(a.id)}>{retrying===a.id?'Requesting…':'Retry storage'}</button>}
  </section>;
 })}{notice&&<small role="status">{notice}</small>}</div>;
}

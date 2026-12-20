'use client';
import {useState} from 'react';
export type Attachment={id:string;mime:string;size:number|null;state:'pending'|'working'|'ready'|'failed'|'unsupported'|'removed';retryable:boolean};
const endpoint='/api/welmity-whatsapp-live';
const imageTypes=['image/jpeg','image/png','image/webp'];
export function AttachmentCards({items,disabled=false}:{items?:Attachment[];disabled?:boolean}){
 const [preview,setPreview]=useState<string|null>(null);
 const [retrying,setRetrying]=useState<string|null>(null);
 const [notice,setNotice]=useState('');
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
  const url=endpoint+'?view=attachment&attachmentId='+encodeURIComponent(a.id);
  const image=imageTypes.includes(a.mime);
  return <section key={a.id} className="wli-attachment">
   <strong>{a.state==='removed'?'Expired or removed attachment':image?'Image attachment':a.mime==='application/pdf'?'PDF document':'File attachment'}</strong>
   {a.size&&a.state!=='removed'?<small>{Math.ceil(a.size/1024)} KB</small>:null}
   {a.state==='ready'?<>
    {image&&preview===a.id&&
     /* eslint-disable-next-line @next/next/no-img-element */
     <img src={url+'&preview=1'} alt="Incoming WhatsApp attachment" loading="lazy" referrerPolicy="no-referrer"/>}
    <div className="wli-attachment-actions">
     {image&&<button type="button" disabled={disabled} onClick={()=>setPreview(preview===a.id?null:a.id)}>{preview===a.id?'Hide image':'View image'}</button>}
     {!disabled&&<a href={url} download>Download</a>}
    </div>
   </>:<small>{a.state==='unsupported'?'Unsupported file type or size':a.state==='removed'?'Content unavailable under retention policy':a.state==='failed'?'Storage interrupted':a.state==='working'?'Storing securely…':'Waiting for secure storage'}</small>}
   {a.state!=='removed'&&a.retryable&&a.state!=='ready'&&<button type="button" disabled={disabled||!!retrying} onClick={()=>void retry(a.id)}>{retrying===a.id?'Requesting…':'Retry storage'}</button>}
  </section>;
 })}{notice&&<small role="status">{notice}</small>}</div>;
}

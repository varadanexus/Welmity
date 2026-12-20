'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {fetchWhatsAppPdf,WHATSAPP_ATTACHMENT_MAX,whatsappAttachmentUrl} from '../../lib/admin/whatsapp-attachment-preview';
import WelmityPdfPreview from './welmity-pdf-preview';
import './whatsapp-pdf-preview-modal.css';

export default function WhatsAppPdfPreviewModal({id,conversationId,onClose}:{id:string;conversationId?:string;onClose:()=>void}){
 const title=useId();
 const dialog=useRef<HTMLDialogElement>(null);
 const close=useRef<HTMLButtonElement>(null);
 const [src,setSrc]=useState<string|null>(null);
 const [error,setError]=useState('');
 const [fullscreen,setFullscreen]=useState(false);
 const [fullscreenError,setFullscreenError]=useState(false);

 useEffect(()=>{
  const element=dialog.current!;
  const opener=document.activeElement;
  element.showModal();
  close.current?.focus();
  const onFullscreen=()=>setFullscreen(document.fullscreenElement===element);
  document.addEventListener('fullscreenchange',onFullscreen);
  return()=>{
   document.removeEventListener('fullscreenchange',onFullscreen);
   if(document.fullscreenElement===element)void document.exitFullscreen().catch(()=>{});
   element.close();
   if(opener instanceof HTMLElement&&opener.isConnected)opener.focus();
  };
 },[]);

 useEffect(()=>{
  const abort=new AbortController();
  const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(15000)]);
  let temporary:string|undefined;
   void fetchWhatsAppPdf(id,signal,fetch,conversationId).then(blob=>{
   if(!abort.signal.aborted){temporary=URL.createObjectURL(blob);setSrc(temporary);}
  }).catch(()=>{if(!abort.signal.aborted)setError('PDF preview unavailable. Check your access or try downloading the PDF.');});
  return()=>{abort.abort();if(temporary)URL.revokeObjectURL(temporary);};
  },[id,conversationId]);

 async function toggleFullscreen(){
  const element=dialog.current;
  if(!element)return;
  setFullscreenError(false);
  try{
   if(document.fullscreenElement===element)await document.exitFullscreen();
   else await element.requestFullscreen();
  }catch{setFullscreenError(true);}
 }

 return <dialog ref={dialog} className="wli-pdf-modal" aria-labelledby={title}
  onCancel={event=>{event.preventDefault();onClose();}}>
  <header>
   <h2 id={title}>PDF attachment preview</h2>
   <div>
    <a className="wa-secondary" href={whatsappAttachmentUrl(id,conversationId)} download>Download PDF</a>
    <button type="button" className="wa-secondary" onClick={()=>void toggleFullscreen()}>{fullscreen?'Exit fullscreen':'Fullscreen'}</button>
    <button type="button" className="wa-secondary" ref={close} onClick={onClose}>Close</button>
   </div>
  </header>
  {fullscreenError&&<p role="status">Fullscreen is unavailable in this browser.</p>}
  {error?<p role="alert">{error}</p>:src?<WelmityPdfPreview src={src} name="WhatsApp PDF attachment" limit={WHATSAPP_ATTACHMENT_MAX} expanded/>:
   <p role="status">Loading PDF…</p>}
 </dialog>;
}
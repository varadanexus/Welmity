'use client';
import CommandIcon from './command-icons';
import {useEffect,useRef,useState} from 'react';
import {OUTBOUND_MIME,OUTBOUND_UPLOAD,canCaption} from '../../lib/admin/whatsapp-outbound-media';
import WelmityPdfPreview from './welmity-pdf-preview';

export type PendingMedia={file:File;id:string;conversationId:string};

export function uploadPendingMedia(media:PendingMedia,request:XMLHttpRequest,progress:(n:number)=>void){
 return new Promise<void>((resolve,reject)=>{
  const url=OUTBOUND_UPLOAD+'&uploadId='+encodeURIComponent(media.id)+'&conversationId='+encodeURIComponent(media.conversationId);
  request.open('POST',url);
  request.timeout=65000;
  request.setRequestHeader('Content-Type',media.file.type);
   request.setRequestHeader('X-WA-Filename',encodeURIComponent(media.file.name.slice(0,160)));
  request.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.round(e.loaded/e.total*100));};
  request.onload=()=>{
   let result:{ok?:boolean;error?:string}|null=null;
   try{result=JSON.parse(request.responseText);}catch{}
   if(request.status===200&&result?.ok===true)resolve();
   else reject(Error(result?.error||'Upload unavailable. Retry the same file.'));
  };
  request.onerror=request.ontimeout=()=>reject(Error('Upload interrupted. Retry the same file.'));
  request.onabort=()=>reject(Error('Upload cancelled.'));
  request.send(media.file);
 });
}

export function OutboundPicker({disabled,onPick}:{disabled:boolean;onPick:(files:FileList)=>void}){
 const input=useRef<HTMLInputElement>(null);
 return <>
  <input type="file" multiple hidden ref={input} accept={OUTBOUND_MIME.join(',')} onChange={e=>{
   if(e.target.files?.length)onPick(e.target.files);e.target.value='';
  }}/>
  <button type="button" className="wa-secondary" aria-label="Attach file" title="Attach file" disabled={disabled} onClick={()=>input.current?.click()}><CommandIcon name="wa-clip"/></button>
 </>;
}

export function OutboundPreview({media,progress,busy,onRemove}:{media:PendingMedia;progress:number|null;busy:boolean;onRemove:()=>void}){
 const [src,setSrc]=useState('');
 const [pdf,setPdf]=useState(false);
 const [image,setImage]=useState(false);
 const file=media.file;
 useEffect(()=>{const url=URL.createObjectURL(file);setSrc(url);return()=>URL.revokeObjectURL(url);},[file]);
 return <div className="wli-attachment wli-outbound-preview">
  <strong>{file.name}</strong><small>{Math.ceil(file.size/1024)} KB</small>
  {src&&(file.type.startsWith('audio/')?<audio controls src={src}/>:file.type==='video/mp4'?<video controls playsInline src={src}/>:file.type==='application/pdf'?<>
   <button type="button" className="wa-secondary" aria-expanded={pdf} disabled={busy} onClick={()=>setPdf(v=>!v)}><CommandIcon name="wa-view" size={16}/>{pdf?'Hide PDF':'Preview PDF'}</button>
   {pdf&&<WelmityPdfPreview src={src} name={file.name} limit={file.size}/>}
  </>:<>
   <button type="button" className="wa-secondary" aria-expanded={image} disabled={busy} onClick={()=>setImage(v=>!v)}><CommandIcon name="wa-view" size={16}/>{image?'Hide image':'Preview image'}</button>
   {image&&<img src={src} alt="Selected attachment preview"/>}</>)}
  {!canCaption(file.type)&&<small>{file.type} · Captions are not supported.</small>}
  {progress!==null&&<label> {progress<100?'Uploading':'Securing in Drive…'} <progress max={100} value={progress}/></label>}
  <button type="button" className="wa-secondary" disabled={busy&&progress===null} onClick={onRemove}>{progress!==null?'Cancel upload':'Remove attachment'}</button>
 </div>;
}
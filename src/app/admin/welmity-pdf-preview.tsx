'use client';
import {useEffect,useRef,useState} from 'react';
import type {PDFDocumentProxy,PDFDocumentLoadingTask,RenderTask} from 'pdfjs-dist';


const ASSETS='/welmity-pdf/6.5.438/';
type Loaded={src:string;doc:PDFDocumentProxy;annotationMode:number};

export default function WelmityPdfPreview({src,name,limit,expanded=false}:{src:string;name:string;limit?:number;expanded?:boolean}){
 const [loaded,setLoaded]=useState<Loaded|null>(null);
 const [page,setPage]=useState(1);
 const [error,setError]=useState('');
 const [rendering,setRendering]=useState(true);
 const [zoom,setZoom]=useState<number|null>(null);
 const [width,setWidth]=useState(0);
 const holder=useRef<HTMLDivElement>(null);

 useEffect(()=>{
  const target=holder.current;
  if(!target||!expanded)return;
  const observer=new ResizeObserver(()=>setWidth(target.clientWidth));
  observer.observe(target);
  return()=>observer.disconnect();
 },[expanded]);

 useEffect(()=>{
  let stopped=false,task:PDFDocumentLoadingTask|undefined;
  const abort=new AbortController();
  setLoaded(null);setPage(1);setError('');setRendering(true);
  async function load(){
   try{
    const url=new URL(src);
    if(url.protocol!=='blob:'||url.origin!==window.location.origin)throw Error('Not a local preview.');
    const response=await fetch(src,{signal:abort.signal});
    if(!response.ok)throw Error('Preview unavailable.');
    const blob=await response.blob();
    if(blob.type!=='application/pdf'||blob.size<5||limit!==undefined&&blob.size>limit)throw Error('Invalid PDF size or type.');
    const bytes=new Uint8Array(await blob.slice(0,1024).arrayBuffer());
    if(!String.fromCharCode(...bytes).includes('%PDF-'))throw Error('Invalid PDF.');
    if(stopped)return;
    const pdf=await import('pdfjs-dist');
    if(stopped)return;
    const assets=new URL(ASSETS,window.location.origin).href;
    pdf.GlobalWorkerOptions.workerSrc=assets+'pdf.worker.min.mjs';
    // Decode only bytes already fetched and authorized by the parent screen.
    // No PDF viewer HTML, script sandbox, interactive annotations, or external CDN.
    const options={url:src,enableXfa:false,isEvalSupported:false,stopAtErrors:true,
      cMapUrl:assets+'cmaps/',cMapPacked:true,standardFontDataUrl:assets+'standard_fonts/',
      wasmUrl:assets+'wasm/',iccUrl:assets+'iccs/',maxImageSize:16000000,canvasMaxAreaInBytes:64000000};
    task=pdf.getDocument(options);
    const doc=await task.promise;
    // Inspect parsed actions, including form fields. Never instantiate a
    // scripting manager or expose attachment payloads, links or widgets.
    const [scripted,opening]=await Promise.all([doc.hasJSActions(),doc.getOpenAction()]);
    if(scripted||opening?.has('action')||opening?.has('url')){
     if(!stopped){setError('Preview blocked: this PDF contains scripts or an opening action. EMS did not run them.');setRendering(false)}
     return;
    }
    if(!stopped)setLoaded({src,doc,annotationMode:pdf.AnnotationMode.DISABLE});
   }catch{if(!stopped){setError('Safe preview unavailable. The PDF may be protected, damaged or unsupported.');setRendering(false);}}
  }
  void load();
  return()=>{stopped=true;abort.abort();if(task)void task.destroy().catch(()=>{});};
 },[src,limit]);

 useEffect(()=>{
  const target=holder.current;
  if(!loaded||loaded.src!==src||!target)return;
  let stopped=false,render:RenderTask|undefined,canvas:HTMLCanvasElement|undefined;
  target.replaceChildren();setRendering(true);setError('');
  async function draw(){
   try{
    const p=await loaded!.doc.getPage(page);
    if((await p.getJSActions())?.size){
     if(!stopped){setError('Page preview blocked: this page contains scripted actions. EMS did not run them.');setRendering(false)}
     return;
    }
    if(stopped)return;
    const base=p.getViewport({scale:1});
    if(!Number.isFinite(base.width)||!Number.isFinite(base.height)||base.width<=0||base.height<=0)throw Error('Invalid page dimensions.');
    const available=expanded?Math.max(1,(width||target!.clientWidth)-24):Math.max(200,Math.min(1150,target!.clientWidth-24));
    const density=Math.min(window.devicePixelRatio||1,2);
    const displayWidth=zoom===null?available:base.width*zoom;
    const scale=Math.min(displayWidth*density/base.width,2200/base.width,3000/base.height,4);
    const viewport=p.getViewport({scale});
    canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.ceil(viewport.width));canvas.height=Math.max(1,Math.ceil(viewport.height));
    canvas.style.width=(expanded?displayWidth:Math.min(available,viewport.width/density))+'px';
    if(!expanded)canvas.style.maxWidth='100%';
    canvas.style.height='auto';canvas.style.display='block';canvas.style.margin='auto';canvas.style.background='white';
    canvas.setAttribute('role','img');canvas.setAttribute('aria-label',name+', page '+page);
    render=p.render({canvas,viewport,annotationMode:loaded!.annotationMode,background:'#ffffff'});
    await render.promise;
    if(!stopped){target!.replaceChildren(canvas);setRendering(false);}
   }catch{if(!stopped){setError('This page could not be rendered safely.');setRendering(false);}}
  }
  void draw();
  return()=>{stopped=true;render?.cancel();target.replaceChildren();if(canvas){canvas.width=0;canvas.height=0;}};
 },[loaded,src,page,name,expanded,width,zoom]);

 const current=loaded?.src===src?loaded:null;
 return <section className={expanded?'wli-pdf-viewer':undefined} aria-label={'PDF preview: '+name} style={{width:'100%',minWidth:0,border:'1px solid #dce6ea',borderRadius:6,background:'#f0f3f5',overflow:'hidden'}}>
  <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:10,flexWrap:'wrap',padding:8,background:'#fff',borderBottom:'1px solid #dce6ea'}}>
   <button type="button" className="wa-secondary" disabled={!current||page<=1||rendering} onClick={()=>setPage(v=>Math.max(1,v-1))}>Previous</button>
   <span aria-live="polite">{current?'Page '+page+' of '+current.doc.numPages:'PDF preview'}</span>
   <button type="button" className="wa-secondary" disabled={!current||page>=current.doc.numPages||rendering} onClick={()=>setPage(v=>Math.min(current?.doc.numPages??1,v+1))}>Next</button>
   {expanded?<>
    <button type="button" className="wa-secondary" disabled={!current||zoom===0.5} aria-label="Zoom out" onClick={()=>setZoom(v=>Math.max(0.5,(v??1)-0.25))}>−</button>
    <span aria-live="polite">{zoom===null?'Fit width':Math.round(zoom*100)+'%'}</span>
    <button type="button" className="wa-secondary" disabled={!current||zoom===3} aria-label="Zoom in" onClick={()=>setZoom(v=>Math.min(3,(v??1)+0.25))}>+</button>
    <button type="button" className="wa-secondary" disabled={!current||zoom===null} onClick={()=>setZoom(null)}>Fit to width</button>
   </>:null}
  </div>
  {error?<p role="alert" style={{padding:12}}>{error}</p>:rendering?<p role="status" style={{textAlign:'center',padding:12}}>Rendering PDF…</p>:null}
  <div ref={holder} tabIndex={expanded?0:undefined} role={expanded?'region':undefined} aria-label={expanded?'PDF page':undefined}
   style={{maxHeight:expanded?undefined:'65vh',minHeight:error||expanded?0:120,overflow:'auto',padding:error?0:12}}/>
  <small style={{display:'block',padding:'8px 12px',background:'#fff'}}>Static pages only. Fields, signatures and annotations may be hidden. EMS does not verify signatures or open attachments. If authorized, download only trusted originals and keep scripts disabled.</small>
 </section>;
}

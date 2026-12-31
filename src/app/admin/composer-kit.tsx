'use client';
import {documentFetch} from './file-transfer';
import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {cleanRich,escaped,mailLink} from '../../lib/admin/mail-rich';
import type {DriveMailRow} from './zoho-drive-picker';
import './outbound.css';
import './composer-kit.css';

export function SplitComposer({children,html,preview=true}:{children:ReactNode;html:string;preview?:boolean}){
 return <div className="om-columns unified"><article>{children}</article>{preview&&<article><h2>Live preview</h2><iframe title="Outgoing email preview" sandbox="" referrerPolicy="no-referrer" srcDoc={'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;color:#111;overflow-wrap:anywhere}img{max-width:100%}</style>'+html}/></article>}</div>;
}
export function Editor({content,plain,change,disabled,limit,signature,warn,children}:{content:string;plain:boolean;change:(s:string,plain:boolean)=>void;disabled:boolean;limit:number;signature:string;warn:(s:string)=>void;children?:ReactNode}){
 const ref=useRef<HTMLDivElement>(null),selection=useRef<Range|null>(null),last=useRef<string|null>(null);
 useLayoutEffect(()=>{const el=ref.current;if(!el){last.current=null;return}if(last.current!==content){el.innerHTML=cleanRich(content);last.current=content;selection.current=null}},[plain,content]);
 function remember(){const s=getSelection();if(s?.rangeCount&&ref.current?.contains(s.getRangeAt(0).commonAncestorContainer))selection.current=s.getRangeAt(0).cloneRange()}
 function update(){const el=ref.current;if(el){last.current=cleanRich(el.innerHTML);change(last.current,false);remember()}}
 function focus(){const el=ref.current;if(!el||!el.isContentEditable)return false;const range=selection.current;el.focus();if(range&&el.contains(range.commonAncestorContainer)){const s=getSelection();s?.removeAllRanges();s?.addRange(range)}return true}
 function command(key:string,value?:string){if(!focus())return;document.execCommand(key,false,value);update()}
 const dialog=useRef<HTMLDialogElement>(null),label=useRef<HTMLInputElement>(null),address=useRef<HTMLInputElement>(null);
 const saved=useRef<{range:Range;anchor:Element|null;text:string}|null>(null);
 const [editing,setEditing]=useState(false),[error,setError]=useState('');
 function link(){
  remember();if(!focus())return;remember();const range=selection.current?.cloneRange();
  if(!range||!ref.current?.contains(range.commonAncestorContainer))return;
  const n=range.commonAncestorContainer;
  const selected=n.nodeType===1&&range.endOffset===range.startOffset+1?n.childNodes[range.startOffset]:null;
  const anchor=selected instanceof HTMLAnchorElement?selected:(n instanceof Element?n:n.parentElement)?.closest('a')??null;
  const text=anchor?.textContent??range.toString();saved.current={range,anchor,text};
  setEditing(!!anchor);setError('');label.current!.value=text;address.current!.value=anchor?.getAttribute('href')||'';
  dialog.current!.showModal();(text?address:label).current?.focus();
 }
 function finish(action:'cancel'|'remove'|'save'){
  const entry=saved.current;if(!entry)return;
  const href=mailLink(address.current!.value);
  if(action==='save'&&!href){setError('Enter a valid https://, http://, mailto: or tel: URL.');address.current?.focus();return}
  const text=label.current!.value.trim()?label.current!.value:href;
  const {range,anchor}=entry;saved.current=null;dialog.current?.close();
  if(!ref.current?.contains(range.commonAncestorContainer)||anchor&&!ref.current.contains(anchor))return;
  selection.current=range;
  if(action==='cancel'){focus();return}
  if(anchor)range.selectNodeContents(anchor);
  if(action==='remove'){command('unlink');return}
  if(!range.collapsed&&text===entry.text){command('createLink',href);return}
  const node=document.createElement('a');node.setAttribute('href',href);
  // Retain a formatted label's common inline wrappers without copying old text or links.
  let target:HTMLElement=node;
  let source=(anchor||range.cloneContents()).firstChild;
  while(source instanceof HTMLElement&&!source.nextSibling&&/^(B|I|U|STRONG|EM|SPAN|FONT)$/.test(source.tagName)){
   target=target.appendChild(source.cloneNode(false) as HTMLElement);source=source.firstChild;
  }
  target.textContent=text;
  if(anchor)range.selectNode(anchor);
  command('insertHTML',cleanRich(node.outerHTML));
 }
 return <><div className="om-row uk-tools" role="toolbar" aria-label="Message formatting">
 <button onClick={()=>{if(plain||confirm('Convert to plain text? Formatting and inline images will be removed.'))change(plain?escaped(content):ref.current?.innerText||'',!plain)}}>{plain?'Use rich text':'Plain text'}</button>
 {!plain&&<>{Object.entries({bold:'B',italic:'I',underline:'U',insertUnorderedList:'• List',insertOrderedList:'1. List',justifyLeft:'Left',justifyCenter:'Centre',justifyRight:'Right',removeFormat:'Clear formatting'}).map(([key,label])=><button key={key} title={key} aria-label={key} onMouseDown={e=>e.preventDefault()} onClick={()=>command(key)}>{label}</button>)}
 <select aria-label="Font family" value="" onChange={e=>command('fontName',e.target.value)}><option disabled value="">Font</option>{['Arial','Georgia','monospace'].map(f=><option key={f}>{f}</option>)}</select>
 <select aria-label="Font size" value="" onChange={e=>command('fontSize',e.target.value)}><option disabled value="">Size</option>{[1,2,3,4,5,6,7].map(x=><option key={x} value={x}>{x}</option>)}</select>
 {['Text','Highlight'].map((label,i)=><label key={label}>{label}<input type="color" defaultValue={i?'#fff4b8':'#0b2d4a'} onChange={e=>command(i?'hiliteColor':'foreColor',e.target.value)}/></label>)}
 <button type="button" aria-haspopup="dialog" onMouseDown={e=>e.preventDefault()} onClick={link}>Insert link</button>
 <dialog className="uk-link" ref={dialog} aria-label={editing?'Edit link':'Insert link'} onCancel={e=>{e.preventDefault();finish('cancel')}}>
  <form onSubmit={e=>{e.preventDefault();finish('save')}}>
   <h2>{editing?'Edit Link':'Insert Link'}</h2>
   <label>Display text<input ref={label} placeholder="Use URL if empty" autoComplete="off"/></label>
   <label>URL<input ref={address} inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://www.welmity.com" aria-invalid={!!error} onChange={()=>setError('')}/></label>
   {error&&<span role="alert">{error}</span>}
   <div>{editing&&<button type="button" onClick={()=>finish('remove')}>Remove Link</button>}<button type="button" onClick={()=>finish('cancel')}>Cancel</button><button className="om-primary" type="submit">{editing?'Update':'Insert'}</button></div>
  </form>
 </dialog>
 {!!limit&&<label>Inline image<input type="file" accept="image/jpeg,image/png" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;if(!/^image\/(jpeg|png)$/.test(f.type)||f.size>limit)return warn(`Use JPEG or PNG up to ${limit/1000} KB.`);const reader=new FileReader();reader.onload=()=>command('insertImage',String(reader.result));reader.onerror=()=>warn('Cannot read image.');reader.readAsDataURL(f)}}/></label>}</>}
 {signature&&<button onClick={()=>change(content+(plain?'\n'+signature:'<br>'+escaped(signature)),plain)}>Signature</button>}{children}</div>
 {plain?<textarea rows={10} aria-label="Message" value={content} onChange={e=>change(e.target.value,true)}/>:<div ref={ref} className="om-body" role="textbox" aria-label="Message" aria-multiline contentEditable={!disabled} onKeyUp={remember} onMouseUp={remember} onBlur={remember} onInput={update} onDrop={e=>e.preventDefault()} onPaste={e=>{e.preventDefault();command('insertText',e.clipboardData.getData('text/plain'))}}/>}</>;
}
export async function driveCopy(row:DriveMailRow){
 const r=await documentFetch('/api/welmity-admin',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'drive-document-download',id:row.id,revision:row.revision})});
 if(!r.ok)throw Error('Drive file unavailable or changed. Refresh the picker.');const blob=await r.blob();if(blob.size!==Number(row.size_bytes))throw Error('Drive file changed.');return new File([blob],row.name,{type:row.mime});
}
export function Attachment({name,file,remove,warn}:{name:string;file:()=>Promise<Blob>;remove?:()=>void;warn:(s:string)=>void}){
 const [url,set]=useState(''),[busy,wait]=useState(false);
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url]);
 async function access(download:boolean){wait(true);try{const blob=await file();const mime=/\.pdf$/i.test(name)?'application/pdf':/\.png$/i.test(name)?'image/png':/\.jpe?g$/i.test(name)?'image/jpeg':'';if(!mime)throw Error('Unsupported preview.');const src=URL.createObjectURL(blob.slice(0,blob.size,mime));if(download){const a=document.createElement('a');a.href=src;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(src),30000)}else set(src)}catch(e){warn((e as Error).message)}finally{wait(false)}}
 return <div className="om-row"><b>{name}</b><button disabled={busy} onClick={()=>url?set(''):access(false)}>{url?'Close preview':'Preview'}</button><button disabled={busy} onClick={()=>access(true)}>Download</button>{remove&&<button onClick={remove}>Remove</button>}{url&&(/\.pdf$/i.test(name)?<iframe title={name} src={url}/>:<img alt={name} src={url}/>)}</div>;
}
'use client';
import type {FormEvent,ReactNode,Ref} from 'react';
type Option={id:string;name:string;subfolder_name?:string|null};
export function Destination({title='Destination',value,options,choose,empty='Select…',root=false}:{title?:string;value:string;options:Option[];choose:(id:string)=>void;empty?:string;root?:boolean}){
 return <label className="wdoc-field">{title}<select required={!root} value={value} onChange={e=>choose(e.target.value)}><option value="">{root?'Department root':empty}</option>{options.map(o=><option key={o.id} value={o.id}>{o.name}{o.subfolder_name?' · '+o.subfolder_name:''}</option>)}</select></label>;
}
export function BusinessFolder({categories,category,reference,choose,change}:{categories:string[];category:string;reference:string;choose:(v:string)=>void;change:(v:string)=>void}){
 return <><Destination title="Subfolder category" options={categories.map(name=>({id:name,name}))} value={category} choose={choose} root/>{category&&<label className="wdoc-field">Optional public business reference<input value={reference} maxLength={21} placeholder="CMP-000001" pattern="[A-Z]{2,8}-[0-9]{1,12}" onChange={e=>change(e.target.value.toUpperCase())}/></label>}</>;
}
export function Attestation({checked,change}:{checked:boolean;change:(v:boolean)=>void}){
 return <label><input type="checkbox" required checked={checked} onChange={e=>change(e.target.checked)}/> I verified there is no personal, clinical, financial or other confidential information in the file, name or notes.</label>;
}
export function FileUpload({input,busy,attest,check,submit,children,mime,select,blocked,multiple=false,drop}:{input:Ref<HTMLInputElement>;busy:boolean;attest:boolean;check:(v:boolean)=>void;submit:(e:FormEvent<HTMLFormElement>)=>void;children?:ReactNode;mime?:string;select?:(f:FileList|null)=>void;blocked:boolean;multiple?:boolean;drop?:(files:FileList)=>void}){
 return <form className="wdoc-rename-box" onSubmit={submit}><h3>{mime?'Upload new revision':'Upload documents'}</h3><fieldset disabled={busy}>
  <div className="wdoc-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(busy)return;const list=e.dataTransfer.files;if(drop){drop(list);return}const el=e.currentTarget.querySelector('input');if(el&&list.length===1){el.files=list;select?.(list);check(false)}}}><label>{mime?'Same file type':'PDF, PNG or JPEG'} · up to 2 MiB each<input type="file" ref={input} multiple={multiple} required={!multiple} accept={mime??'application/pdf,image/png,image/jpeg'} onChange={e=>{select?.(e.target.files);check(false)}}/></label></div>
  {children}<Attestation checked={attest} change={check}/><button className="wa-primary" disabled={blocked||!attest}>{busy?'Working…':mime?'Upload revision':'Upload'}</button></fieldset></form>;
}
export function Rename({name,value,change,busy,submit,cancel}:{name:string;value:string;change:(v:string)=>void;busy:boolean;submit:(e:FormEvent<HTMLFormElement>)=>void;cancel:()=>void}){
 return <form className="wdoc-rename-box" onSubmit={submit}><h3>Rename {name}</h3><label>New name without extension<input required maxLength={120} disabled={busy} value={value} onChange={e=>change(e.target.value)}/></label><div className="wdoc-toolbar"><button className="wa-primary" disabled={busy||!value.trim()}>Rename</button><button className="wa-secondary" type="button" disabled={busy} onClick={cancel}>Cancel</button></div></form>;
}
type Kind='move'|'copy';
export function Transfer({kind,switchTo,source,folders,folder,choose,children,submit,busy,valid,cancel}:{kind:Kind;switchTo?:(v:Kind)=>void;source:ReactNode;folders?:Option[];folder?:string;choose?:(id:string)=>void;children?:ReactNode;submit:(e:FormEvent<HTMLFormElement>)=>void;busy:boolean;valid:boolean;cancel?:()=>void}){
 return <form className="wdoc-rename-box" onSubmit={e=>{e.preventDefault();if(valid&&!busy)submit(e)}}><h3>Move or copy</h3><p>Copies include only the current file. Documents with version history cannot be moved.</p><fieldset disabled={busy}>
  {switchTo&&<label className="wdoc-field">Operation<select value={kind} onChange={e=>switchTo(e.target.value==='move'?'move':'copy')}><option value="copy">Copy</option><option value="move">Move</option></select></label>}{source}
  {folders&&choose&&<Destination title="Destination department" value={folder??''} choose={choose} options={folders}/>}{children}
  <div className="wdoc-toolbar">{folders&&<button className="wa-primary" disabled={!valid}>{kind==='move'?'Move':'Copy'}</button>}{cancel&&<button className="wa-secondary" type="button" onClick={cancel}>Cancel</button>}</div>
 </fieldset></form>;
}
type State='ready'|'archived'|'recycled';
export function LifecycleTabs({view,select,busy,counts}:{view:State;select:(s:State)=>void;busy:boolean;counts?:{archived:number;recycled:number}}){
 return <div className="wdoc-toolbar" aria-label="Document lifecycle">{(['ready','archived','recycled'] as const).map(s=><button key={s} type="button" disabled={busy} className={view===s?'wa-primary':'wa-secondary'} aria-pressed={view===s} onClick={()=>select(s)}>{s==='ready'?'Active files':s==='archived'?'Archives':'Recycle bin'}{counts&&s!=='ready'?` (${counts[s]})`:''}</button>)}</div>;
}
export function LifecycleTable<T extends Option&{size_bytes:number;inactive_at?:string|null;inactive_by?:string|null}>({rows,location,actions,metadata=false}:{rows:T[];location:(r:T)=>string;actions:(r:T)=>ReactNode;metadata?:boolean}){
 return <><p>Files stay in their original Drive folders. Restore verifies the registered file and location. No permanent deletion or Drive trash operation.</p><div className="wa-table-scroll"><table><thead><tr><th>File</th><th>Original location</th><th>Size</th>{metadata&&<><th>Updated</th><th>Actor reference</th></>}<th>Action</th></tr></thead><tbody>{rows.map(d=><tr key={d.id}><td>{d.name}</td><td>{location(d)}{d.subfolder_name?' / '+d.subfolder_name:''}</td><td>{(d.size_bytes/1024).toFixed(1)} KB</td>{metadata&&<><td>{d.inactive_at?new Date(d.inactive_at).toLocaleString('en-IN'):'—'}</td><td>{d.inactive_by??'—'}</td></>}<td><div className="wdoc-toolbar">{actions(d)}</div></td></tr>)}</tbody></table></div>{!rows.length&&<p>No entries.</p>}</>;
}
export function AttachmentRow({file,children}:{file:{name:string;size:number};children:ReactNode}){
 return <div className="zattach-row"><div><strong>{file.name}</strong><small>{(file.size/1024).toFixed(1)} KiB{file.size>2097152?' · exceeds 2 MiB pilot limit':''}</small></div><div className="zattach-actions">{children}</div></div>;
}
'use client';
import {documentFetch} from './file-transfer';
import {createContext,useContext,useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {normalizeUsername,normalizeMobile} from '../../lib/admin/identifiers';
import {changed} from './use-safe-refresh';
import {clearWorkspaceCache} from './workspace-cache';
import RecordModal,{recordFormId} from './record-modal';
import './owner-profile.css';

const fields=['full_name','display_name','designation','department','work_email','office_phone','business_mobile','username','portrait'] as const;
type Field=typeof fields[number];
export type OwnerCard=Record<Field,string>&{revision:number;email:string;fresh:boolean;folder?:string;photoRevision:string};
const labels:Record<Field,string>={full_name:'Full name',display_name:'Display name',designation:'Designation',department:'Department',work_email:'Professional email',office_phone:'Office phone',business_mobile:'Professional mobile',username:'Login username',portrait:'Photograph'};
type Account={card?:OwnerCard;id?:string;photo:string;edit:()=>void};
export const OwnerAccount=createContext<Account>({photo:'',edit:()=>{}});
const endpoint='/api/welmity-admin';
async function post<T>(body:object,path='',signal?:AbortSignal):Promise<T>{
 const res=await fetch(endpoint+path,{method:'POST',credentials:'same-origin',cache:'no-store',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 if([401,403].includes(res.status))window.dispatchEvent(new Event('ems:denied'));
 const result=await res.json();
 if(!res.ok)throw Error(result.error||'Profile request failed.');
 return result;
}
export function OwnerProvider({card,id,children}:{card?:OwnerCard;id?:string;children:ReactNode}){
 const [photo,show]=useState(''),[editing,edit]=useState(false);
 const portrait=card?.portrait,revision=card?.photoRevision;
 useEffect(()=>{
  show('');if(!portrait||!revision)return;
  let url='';const ac=new AbortController();
  void (async()=>{
   const res=await documentFetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',signal:ac.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'drive-document-download',id:portrait,revision})});
   if(!res.ok)return;
   const bytes=await res.arrayBuffer();
   if(ac.signal.aborted||bytes.byteLength>262144)return;
   url=URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));show(url);
  })().catch(()=>{});
  return()=>{ac.abort();if(url)URL.revokeObjectURL(url)};
 },[portrait,revision,id]);
 return <OwnerAccount.Provider value={{card,id,photo,edit:()=>edit(true)}}>{children}
 {editing&&card&&<div className="wa-shell" style={{display:'contents'}}><Editor key={id} initial={card} close={()=>edit(false)}/></div>}</OwnerAccount.Provider>
}
export function OwnerAvatar({name}:{name:string}){
 const {photo}=useContext(OwnerAccount);
 return photo?<img src={photo} alt="" className="op-avatar"/>:<>{name.slice(0,2).toUpperCase()}</>;
}
export function OwnerEditButton({menu=false,dismiss}:{menu?:boolean;dismiss?:()=>void}){
 const {card,edit}=useContext(OwnerAccount);
 if(!card)return null;
 return <button type="button" className={menu?'':'wa-primary'} onClick={()=>{dismiss?.();edit()}}><span className="wc-icon-label">{menu?'Edit My Profile':'Edit Profile'}</span></button>;
}
export function OwnerOverview(){
 const {card}=useContext(OwnerAccount);
 if(!card)return null;
 return <section className="op-overview"><div className="op-heading"><span className="op-picture"><OwnerAvatar name={card.display_name}/></span>
 <div><strong>{card.display_name}</strong><p>{[card.designation,card.department].filter(Boolean).join(' · ')}</p></div><OwnerEditButton/></div>
 <dl className="sa-facts">{fields.slice(0,7).filter(k=>card[k]).map(k=><div key={k}><dt>{labels[k]}</dt><dd>{card[k]}</dd></div>)}</dl></section>
}
async function portraitData(file:File){
 if(!['image/png','image/jpeg'].includes(file.type)||file.size>5242880)throw Error('Choose a JPEG or PNG up to 5 MiB.');
 const bitmap=await createImageBitmap(file);
 try{
  const edge=Math.min(bitmap.width,bitmap.height),canvas=document.createElement('canvas');
  canvas.width=canvas.height=384;
  const ctx=canvas.getContext('2d');if(!ctx||!edge)throw Error('Cannot read this image.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,384,384);
  ctx.drawImage(bitmap,(bitmap.width-edge)/2,(bitmap.height-edge)/2,edge,edge,0,0,384,384);
  return canvas.toDataURL('image/jpeg',0.86);
 }finally{bitmap.close()}
}
function Editor({initial,close}:{initial:OwnerCard;close:()=>void}){
 const {photo,id}=useContext(OwnerAccount);
 const [card,set]=useState(initial),[ready,loaded]=useState(false),[busy,wait]=useState(false),[error,warn]=useState(''),[preview,choose]=useState(''),[approved,approve]=useState(false),[dirty,mark]=useState(false);
 const saved=useRef('');
 useEffect(()=>{const ac=new AbortController();post<OwnerCard>({action:'owner-profile',op:'read'},'',ac.signal).then(v=>{if(!ac.signal.aborted){set(v);loaded(true)}}).catch(e=>{if(!ac.signal.aborted)warn(e.message)});return()=>ac.abort()},[]);
 function change(k:Field,v:string){mark(true);set(prev=>({...prev,[k]:v}))}
 async function save(e:FormEvent){
  e.preventDefault();if(!ready||busy)return;
  if(preview&&!approved)return warn('Confirm the portrait is approved for the corporate Drive folder.');
  wait(true);warn('');
  try{
   normalizeUsername(card.username);normalizeMobile(card.business_mobile);normalizeMobile(card.office_phone);
   if(card.full_name.trim().length<2||card.display_name.trim().length<2)throw Error('Enter a full name and display name.');
   if(preview&&!saved.current){
    const file=await post<{id:string;status:string}>({name:'Owner-portrait-'+crypto.randomUUID()+'.jpg',mime:'image/jpeg',data:preview.split(',')[1],folderId:card.folder,nonConfidential:true},'?document-upload=1');
    if(file.status!=='ready')throw Error('Drive verification is pending. Review Document Management before retrying.');
    saved.current=file.id;
   }
   const profile={...Object.fromEntries(fields.map(k=>[k,card[k].trim()])),revision:card.revision,portrait:saved.current||card.portrait};
   const next=await post<OwnerCard>({action:'owner-profile',op:'save',profile});
   clearWorkspaceCache();
   window.dispatchEvent(new CustomEvent('welmity:owner-profile',{detail:{id,card:{...next,fresh:false}}}));
   close();changed('access');changed('staff');
  }catch(e){warn((e as Error).message)}finally{wait(false)}
 }
 const image=preview||(card.portrait?photo:'');
 return <RecordModal title="Edit my profile" eyebrow="WELMITY · PRIMARY OWNER" busy={busy} close={()=>{if(!dirty||confirm('Discard unsaved profile changes?'))close()}} write={ready} saveLabel="Save changes" error={error}>
 {!ready?<p role="status">{error?'Profile unavailable.':'Opening profile…'}</p>:<form className="op-form" id={recordFormId} onSubmit={save} autoComplete="off">
 <fieldset disabled={busy}><div className="op-heading">
 <span className="op-picture">{image?<img className="op-avatar" src={image} alt="Portrait preview"/>:card.display_name.slice(0,2).toUpperCase()}</span>
 <div><strong>{card.email}</strong><p>Protected Owner account · Role, sign-in email and recovery settings stay unchanged.</p></div></div>
 <div className="op-upload">
 {card.folder?<label>Profile photograph · JPEG or PNG, up to 5 MiB<input type="file" accept="image/jpeg,image/png" onChange={async e=>{
  const file=e.target.files?.[0];e.target.value='';if(!file)return;wait(true);warn('');
  try{choose(await portraitData(file));approve(false);saved.current='';mark(true)}catch(e){warn((e as Error).message)}finally{wait(false)}
 }}/></label>:<p>Corporate Drive uploads are unavailable.</p>}
 {preview&&<label><input type="checkbox" checked={approved} onChange={e=>approve(e.target.checked)}/> I approve this non-confidential portrait for Corporate &amp; Administration in shared Drive.</label>}
 {(preview||card.portrait)&&<button type="button" className="wa-secondary" onClick={()=>{saved.current='';if(!preview)change('portrait','');choose('');approve(false)}}>{preview?'Cancel replacement':'Remove from profile'}</button>}
 </div>
 <h3>Professional identity</h3><p>The display name appears across EMS. Your designation is used for new branded emails. These labels do not change staff assignments.</p>
 <div className="op-grid">{fields.slice(0,-1).map(k=>{
 const sensitive=k==='username'||k==='business_mobile',phone=k==='business_mobile'||k==='office_phone',required=k==='display_name'||k==='full_name';
 return <label key={k}>{labels[k]}{required?' *':''}
 <input type={phone?'tel':k==='work_email'?'email':'text'} value={card[k]} onChange={e=>change(k,e.target.value)} required={required} minLength={required?2:undefined} maxLength={k==='username'?40:k==='work_email'?254:k==='full_name'?150:phone?16:100} disabled={sensitive&&!card.fresh} placeholder={phone?'+91…':undefined} autoComplete="off"/>
 {k==='username'&&<small>Optional login alias. Start with a letter and use 3–40 letters, digits, dots, underscores or hyphens.</small>}
 {k==='business_mobile'&&<small>Directory contact only. The security mobile stays unchanged.</small>}
 </label>})}</div>
 {!card.fresh&&<p className="op-security">Sign in again and reopen this editor within 10 minutes to change your login username or professional mobile.</p>}
 </fieldset></form>}
 </RecordModal>
}

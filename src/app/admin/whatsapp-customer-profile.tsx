'use client';

import {useEffect,useRef,useState} from 'react';
import './whatsapp-customer-profile.css';
import WhatsAppDirectoryMatches from './whatsapp-directory-matches';

const endpoint='/api/welmity-whatsapp-live';

type Profile={
 displayName:string;
 country:string;
 language:string;
 organization:string;
};

const emptyProfile:Profile={
 displayName:'',
 country:'',
 language:'',
 organization:''
};

const fields=[
 ['displayName','Customer name',150],
 ['country','Country',100],
 ['language','Preferred language',80],
 ['organization','Organization',150]
] as const;

export default function WhatsAppCustomerProfile({
 recipientId,
 archived=false,
 disabled=false,
 onInteractionChange
}:{
 recipientId:string;
 archived?:boolean;
 disabled?:boolean;
 onInteractionChange?:(active:boolean)=>void;
}){
 const [profile,setProfile]=useState<Profile>(emptyProfile);
 const [revision,setRevision]=useState<number|null>(null);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [editing,setEditing]=useState(false);
 const [loaded,setLoaded]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [reload,setReload]=useState(0);
 const lock=useRef(false);
 const generation=useRef(0);
 const interaction=useRef(false);

 function setInteraction(value:boolean){
  interaction.current=value;
  onInteractionChange?.(value);
 }

 useEffect(()=>{
  function protect(e:BeforeUnloadEvent){
   if(interaction.current||lock.current){
    e.preventDefault();
    e.returnValue='';
   }
  }
  window.addEventListener('beforeunload',protect);
  return()=>window.removeEventListener('beforeunload',protect);
 },[]);

 useEffect(()=>{
  const ac=new AbortController();
  generation.current++;
  setProfile({...emptyProfile});
  setRevision(null);
  setLoaded(false);
  setLoading(true);
  setEditing(false);
  setError('');
  setNotice('');

  if(archived){
   setLoading(false);
   return()=>ac.abort();
  }

  fetch(
   endpoint+'?view=profile&recipientId='+
   encodeURIComponent(recipientId),
   {
    credentials:'same-origin',
    cache:'no-store',
    signal:ac.signal
   }
  ).then(async r=>{
   const v=await r.json();

   if(!r.ok||v.ok!==true||
      v.recipientId!==recipientId)
    throw Error('Customer profile unavailable.');

   if(!ac.signal.aborted){
    setProfile(v.profile??{...emptyProfile});
    setRevision(v.revision??null);
    setLoaded(true);
   }
  }).catch(()=>{
   if(!ac.signal.aborted)
    setError('Unable to load customer profile.');
  }).finally(()=>{
   if(!ac.signal.aborted)setLoading(false);
  });

  return()=>{
   ac.abort();
   generation.current++;
  };
 },[recipientId,archived,reload]);

 async function save(){
  if(disabled||lock.current||loading||!loaded||
     archived||!editing||
     profile.displayName.trim().length<2)return;

  if(!window.confirm(
   'Save this customer profile? Messaging consent will remain unchanged.'
  ))return;

  lock.current=true;
  setSaving(true);
  setError('');
  setNotice('');

  const current=generation.current;

  try{
   const r=await fetch(endpoint,{
    method:'POST',
    credentials:'same-origin',
    cache:'no-store',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
     action:'save_profile',
     recipientId,
     revision,
     profile
    })
   });

   const v=await r.json();

   if(generation.current!==current)return;

   if(!r.ok||v.ok!==true)
    throw Error(v.error??'Profile update rejected.');

   if(v.recipientId!==recipientId||
      !Number.isSafeInteger(v.revision))
    throw Error('Profile update could not be confirmed.');

   setRevision(v.revision);
   setEditing(false);
   setInteraction(false);
   setNotice('Customer profile saved.');

  }catch(e){
   if(generation.current===current){
    setError(
     e instanceof Error
      ?e.message+' Refresh before retrying.'
      :'Save outcome unknown. Refresh before retrying.'
    );
    setLoaded(false);
    setEditing(false);
    setInteraction(false);
   }
  }finally{
   lock.current=false;
   setSaving(false);
  }
 }

 if(archived)return <section className="wcp">
  <h3>Customer profile</h3>
  <p>Profile access restricted for archived contacts.</p>
 </section>;

 return <section className="wcp">
  <div className="wcp-heading">
   <h3>Customer profile</h3>

   <button type="button"
    className="wcp-secondary"
    disabled={disabled||saving||loading}
    onClick={()=>{
     if(disabled||lock.current)return;
     if(editing&&!window.confirm('Discard unsaved changes?'))
      return;
     setInteraction(false);
     setReload(n=>n+1);
    }}>
    Refresh
   </button>
  </div>

  {loading&&<p role="status">Loading profile...</p>}
  {error&&<p className="wcp-error" role="alert">{error}</p>}
  {notice&&<p className="wcp-success" role="status">{notice}</p>}

  {loaded&&!loading&&<>
   {revision===null&&!editing&&
    <p>No customer profile recorded.</p>}

   {(revision!==null||editing)&&
    <form onSubmit={e=>{
     e.preventDefault();
     void save();
    }}>

     <div className="wcp-fields">
      {fields.map(([key,label,max])=>
       <label key={key}>
        <span>{label}</span>

        {editing?
         <input
          value={profile[key]}
          maxLength={max}
          autoComplete="off"
          disabled={saving}
          required={key==='displayName'}
          onChange={e=>setProfile(p=>({
           ...p,[key]:e.target.value
          }))}/>
         :<strong>{profile[key]||'Not recorded'}</strong>}
       </label>
      )}
     </div>

     {editing&&<div className="wcp-actions">
      <button type="submit"
       className="wcp-primary"
       disabled={disabled||saving||
        profile.displayName.trim().length<2}>
       {saving?'Saving...':'Save profile'}
      </button>

      <button type="button"
       className="wcp-secondary"
       disabled={disabled||saving}
       onClick={()=>{
        if(disabled||lock.current)return;
        if(!window.confirm('Discard unsaved profile changes?'))return;
        setInteraction(false);
        setReload(n=>n+1);
       }}>
       Cancel
      </button>
     </div>}
    </form>}

   {!editing&&<button type="button"
    className="wcp-secondary"
    disabled={disabled||saving}
    onClick={()=>{
     if(disabled||lock.current)return;
     setInteraction(true);
     setNotice('');
     setEditing(true);
    }}>
    {revision===null?'Create profile':'Edit profile'}
   </button>}
  </>}

  {loaded&&!editing&&!saving&&
   <WhatsAppDirectoryMatches
    key={recipientId}
    recipientId={recipientId}/>}

  <small className="wcp-privacy">
   Encrypted customer information. Do not enter diagnoses,
   clinical records or sensitive medical notes.
  </small>
 </section>;
}

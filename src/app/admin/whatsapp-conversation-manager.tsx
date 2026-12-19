'use client';

import {useEffect,useRef,useState} from 'react';

type Assignee={
 id:string;
 display_name:string;
 role_name:string;
};

type Conversation={
 id:string;
 revision:number;
 status:string;
 assigned_to:string|null;
 unread_count:number;
 archived:boolean;
};

const endpoint='/api/welmity-whatsapp-live';

const statuses=[
 ['open','Open'],
 ['awaiting_response','Awaiting response'],
 ['resolved','Resolved'],
 ['archived','Archived']
];

export default function WhatsAppConversationManager({
 conversation,
 messageId,
 disabled,
 onBusyChange,
 onChanged
}:{
 conversation:Conversation;
 messageId:string|null;
 disabled:boolean;
 onBusyChange:(busy:boolean)=>void;
 onChanged:()=>void;
}){
 const [staff,setStaff]=useState<Assignee[]>([]);
 const [staffLoaded,setStaffLoaded]=useState(false);
 const [staffLoading,setStaffLoading]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [blocked,setBlocked]=useState(false);
 const lock=useRef(false);
 const mounted=useRef(true);
 const request=useRef<AbortController|null>(null);

 useEffect(()=>{
  mounted.current=true;

  return()=>{
   mounted.current=false;
   request.current?.abort();
  };
 },[]);

 useEffect(()=>{
  setBlocked(false);
 },[conversation.revision]);

 async function loadStaff(){
  if(request.current||disabled||busy)return;

  const ac=new AbortController();
  request.current=ac;
  setStaffLoading(true);
  setError('');

  try{
   const r=await fetch(endpoint+'?view=assignees',{
    credentials:'same-origin',
    cache:'no-store',
    signal:ac.signal
   });

   const v=await r.json();

   if(!r.ok||v.ok!==true||!Array.isArray(v.assignees))
    throw Error('Staff directory unavailable.');

   if(!ac.signal.aborted){
    setStaff(v.assignees);
    setStaffLoaded(true);

    if(v.hasMore)
     setNotice('Showing the first 200 eligible staff accounts.');
   }

  }catch{
   if(!ac.signal.aborted)
    setError('Unable to load staff directory.');
  }finally{
   if(request.current===ac)request.current=null;
   if(!ac.signal.aborted)setStaffLoading(false);
  }
 }

 async function act(
  operation:string,
  payload:Record<string,unknown>
 ){
  if(lock.current||disabled||blocked)return;

  if(operation==='mark_read'&&
     !window.confirm('Mark all inbound messages through this checkpoint as read, including older messages?'))
   return;

  if(operation!=='mark_read'&&
     !window.confirm('Confirm this conversation update?'))
   return;

  lock.current=true;
  onBusyChange(true);
  setBusy(true);
  setError('');
  setNotice('');

  try{
   const r=await fetch(endpoint,{
    method:'POST',
    credentials:'same-origin',
    cache:'no-store',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
     action:'manage_conversation',
     conversationId:conversation.id,
     revision:conversation.revision,
     operation,
     ...payload
    })
   });

   const v=await r.json();

   if(!r.ok||v.ok!==true||
      v.conversationId!==conversation.id||
      !Number.isSafeInteger(v.revision))
    throw Error('Conversation update could not be confirmed.');

   if(mounted.current){
    setNotice('Conversation updated.');
    onChanged();
   }

  }catch{
   if(mounted.current){
    setBlocked(true);
    setError('Update not confirmed. Refresh before retrying.');
   }
  }finally{
   lock.current=false;
   onBusyChange(false);
   if(mounted.current)setBusy(false);
  }
 }

 const unavailable=disabled||busy||blocked;

 return <section className="wcp wcm">
  <h3>Conversation management</h3>

  <div className="wcm-unread">
   <strong>{conversation.unread_count}</strong>
   <span>Unread messages</span>
  </div>

  <button type="button"
   className="wcp-secondary"
   disabled={unavailable||
    !messageId||
    conversation.unread_count===0}
   onClick={()=>void act('mark_read',{messageId})}>
   Mark messages read through latest displayed inbound
  </button>

  <label>
   <span>Conversation status</span>

   <select
    value={conversation.status}
    disabled={unavailable}
    onChange={e=>void act('status',{status:e.target.value})}>

    {statuses.map(([value,label])=>
     <option key={value}
      value={value}
      disabled={
       conversation.status==='archived'&&
       value!=='archived'&&value!=='open'
      }>
      {label}
     </option>
    )}
   </select>
  </label>

  <label>
   <span>Assigned staff member</span>

   {!staffLoaded?
    <button type="button"
     className="wcp-secondary"
     disabled={unavailable||staffLoading||
      conversation.status==='archived'}
     onClick={()=>void loadStaff()}>
     {staffLoading?'Loading staff...':
      conversation.assigned_to?'View or change assignment':
      'Assign staff'}
    </button>
    :<select
     value={conversation.assigned_to??''}
     disabled={unavailable||
      conversation.status==='archived'}
     onChange={e=>void act('assign',{
      assigneeId:e.target.value||null
     })}>

     <option value="">Unassigned</option>

     {conversation.assigned_to&&
      !staff.some(s=>s.id===conversation.assigned_to)&&
      <option value={conversation.assigned_to}>
       Current assignee unavailable
      </option>}

     {staff.map(s=>
      <option key={s.id} value={s.id}>
       {s.display_name} — {s.role_name}
      </option>
     )}
    </select>}
  </label>

  {busy&&<p role="status">Saving changes...</p>}
  {error&&<p className="wcp-error" role="alert">{error}</p>}
  {notice&&<p className="wcp-success" role="status">{notice}</p>}

  <small className="wcp-privacy">
   Assignment records operational responsibility.
   It does not grant access to confidential messages.
  </small>
 </section>;
}

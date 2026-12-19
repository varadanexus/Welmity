'use client';
import {useEffect,useRef,useState} from 'react';
import './assigned-inbox.css';
type Thread={id:string;reference:string;category:string;status:string;updatedAt:string};
type Message={id:string;direction:string;text:string|null;occurredAt:string;contentRemoved:boolean};
type Detail={conversation:Thread;messages:Message[];hasOlder:boolean};
const endpoint='/api/welmity-whatsapp-assigned';
const date=(v:string)=>new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
export default function AssignedInbox(){
 const [items,setItems]=useState<Thread[]>([]),[detail,setDetail]=useState<Detail|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[hasMore,setHasMore]=useState(false);
 const active=useRef<AbortController|null>(null);
 function clear(){active.current?.abort();active.current=null;setItems([]);setDetail(null);setHasMore(false);setLoading(false);}
 async function load(id?:string){
  active.current?.abort();const ac=new AbortController();active.current=ac;
  setDetail(null);if(!id){setItems([]);setHasMore(false)}setError('');setLoading(true);
  try{
   const r=await fetch(endpoint+(id?'?conversation='+encodeURIComponent(id):''),{credentials:'same-origin',cache:'no-store',signal:ac.signal});
   if(!r.ok)throw Error();const v=await r.json();if(ac.signal.aborted)return;
   if(v.ok!==true)throw Error();
   if(id){if(v.conversation?.id!==id||!Array.isArray(v.messages)||v.messages.length>100)throw Error();setDetail(v)}
   else{if(!Array.isArray(v.items)||v.items.length>100)throw Error();setItems(v.items);setHasMore(v.hasMore===true)}
  }catch{if(!ac.signal.aborted){setItems([]);setDetail(null);setHasMore(false);setError('Assigned inbox unavailable. Sign in with an approved staff account or refresh after checking access.');}}
  finally{if(!ac.signal.aborted)setLoading(false)}
 }
 useEffect(()=>{
  void load();
  const hide=()=>{if(document.hidden){clear();setError('View cleared. Refresh to check your current access.')}};
  const pageHide=()=>clear();
  document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',pageHide);
  return()=>{active.current?.abort();document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',pageHide)};
 },[]);
 return <main className="wa-assigned"><header><div><h1>Assigned conversations</h1><p>Read-only · Active, consented contacts assigned to you</p></div><button onClick={()=>void load()} disabled={loading}>Refresh</button></header>
 {error&&<p role="alert">{error}</p>}{loading&&<p role="status">Checking access…</p>}
 <div className="wa-assigned-grid"><aside aria-label="Assigned conversations">{items.length===0&&!loading&&!error&&<p>No eligible conversations.</p>}{items.map(t=><button key={t.id} aria-pressed={detail?.conversation.id===t.id} disabled={loading} onClick={()=>void load(t.id)}><strong>{t.reference}</strong><span>{t.category} · {t.status}</span><small>{date(t.updatedAt)}</small></button>)}{hasMore&&<p>Showing the latest 100 conversations.</p>}</aside>
 <section aria-label="Conversation history">{detail?<><h2>{detail.conversation.reference}</h2>{detail.hasOlder&&<p>Showing latest 100 messages only.</p>}{detail.messages.map(m=><article className={m.direction==='outbound'?'outbound':''} key={m.id}><small>{m.direction} · {date(m.occurredAt)}</small><p>{m.contentRemoved?'Content removed':m.text??'Content unavailable'}</p></article>)}</>:<p>Select a conversation to read its history.</p>}</section></div></main>
}

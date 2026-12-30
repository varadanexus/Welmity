'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useState,useRef} from 'react';
import {inboundFixtures,inboundFixture,type InboundSnapshot,type TestInboundEvent} from '../../lib/admin/whatsapp-inbound-fixtures';
import type {TestConversation} from '../../lib/admin/whatsapp-register-db';
import './whatsapp-inbound.css';
const time=(v:string)=>new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
export function useWhatsAppInbound(enabled:boolean){
 const [data,setData]=useState<InboundSnapshot|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0);
 useSnapshotRead(background=>{if(!enabled)return ()=>{};const ac=new AbortController();if(!background){setData(null);setLoading(true);setError('');}fetch('/api/welmity-admin?module=whatsapp-test-inbound',{credentials:'same-origin',cache:'no-store',signal:ac.signal}).then(async r=>{if(!ac.signal.aborted&&(r.status===401||r.status===403)){setData(null);window.dispatchEvent(new Event('ems:denied'));throw Error('Access unavailable.')}if(!r.ok)throw Error();const v=await r.json();if(typeof v.available!=='boolean'||v.liveWebhookEnabled!==false||!Array.isArray(v.events))throw Error();if(!ac.signal.aborted)setData(v);}).catch(()=>{if(!background&&!ac.signal.aborted)setError('Incoming test events unavailable. Refresh to retry.');}).finally(()=>{if(!ac.signal.aborted)setLoading(false)});return()=>ac.abort();},[enabled,reload],'whatsapp');
 return {data,loading,error,refresh:()=>setReload(n=>n+1)};
}
export function WhatsAppInboundThread({conversation,state,disabled}:{conversation:TestConversation;state:ReturnType<typeof useWhatsAppInbound>;disabled:boolean}){
 const [fixtureKey,setFixtureKey]=useState<string>(inboundFixtures[0].key),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const pending=useRef<Record<string,unknown>|null>(null),inFlight=useRef(false);
 const events=(state.data?.events??[]).filter(e=>e.conversation_id===conversation.id).toReversed();
 const unread=events.filter(e=>!e.read_at).length,active=['open','waiting'].includes(conversation.status)&&!!conversation.contact_id;
 const hasMigration=state.data?.available===true;
 const blocked=disabled||busy||state.loading||!hasMigration;
 async function action(body:Record<string,unknown>,isNew=false){if(blocked||inFlight.current)return;inFlight.current=true;setBusy(true);setError('');setNotice('');if(isNew)pending.current=body;try{const r=await fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const v=await r.json();if(!r.ok||v.ok!==true){if(isNew)pending.current=null;setError(typeof v.error==='string'?v.error:'Request rejected. Refresh to retry.');return;}if(isNew)pending.current=null;setNotice(v.replayed?'Replay recognized; no duplicate event created.':body.action==='whatsapp-test-inbound-read'?v.changed+' test event(s) marked read.':'Synthetic incoming event recorded.');state.refresh();}catch{setError('Result not confirmed. Refresh before retrying the same event.');}finally{inFlight.current=false;setBusy(false);}}
 function simulate(){if(!active||!inboundFixture(fixtureKey)||pending.current)return;void action({action:'whatsapp-test-inbound-create',eventId:crypto.randomUUID(),conversationId:conversation.id,conversationRevision:conversation.revision,fixtureKey},true);}
 function replay(e:TestInboundEvent){void action({action:'whatsapp-test-inbound-create',eventId:e.id,conversationId:conversation.id,conversationRevision:conversation.revision,fixtureKey:e.fixture_key});}
 return <section className="wwa-inbound" aria-label="Synthetic incoming messages">
  <div className="wwa-heading-row"><h3>Incoming messages <span className="wwa-status">{hasMigration?unread+' unread':'Unavailable'}</span></h3></div>
  {notice&&<p role="status" className="wwa-success">{notice}</p>}{(error||state.error)&&<p className="wa-error" role="alert">{error||state.error}</p>}
  {state.loading?<p role="status">Loading test events…</p>:state.data?.available===false?<p>Apply the reviewed incoming-event migration.</p>:hasMigration&&!events.length?<div className="wwa-inbound-empty">No incoming test events. Use the simulator to test this conversation.</div>:null}
  {!!events.length&&<div className="wwa-inbound-stream">{events.map(e=><article key={e.id} className="wwa-inbound-bubble"><div><strong>Simulated incoming</strong><small>{e.read_at?'Read in EMS':'Unread'}</small></div><p>{inboundFixture(e.fixture_key)?.text??'Fixture unavailable.'}</p><time>{time(e.received_at)} IST</time></article>)}</div>}
  <div className="wwa-inbound-controls">
   <label>Test incoming fixture<select value={fixtureKey} onChange={e=>setFixtureKey(e.target.value)} disabled={blocked||!active||!!pending.current}>{inboundFixtures.map(f=><option key={f.key} value={f.key}>{f.label}</option>)}</select></label>
   <div className="wwa-actions"><button type="button" className="wwa-primary" disabled={blocked||!active||!!pending.current} onClick={simulate}>Simulate incoming</button><button type="button" className="wa-secondary" disabled={blocked||!unread} onClick={()=>void action({action:'whatsapp-test-inbound-read',conversationId:conversation.id})}>Mark all read</button><button type="button" className="wa-secondary" disabled={blocked||!events.length} onClick={()=>replay(events.at(-1)!)}>Replay latest event</button>{pending.current&&<button type="button" className="wa-secondary" disabled={blocked} onClick={()=>{if(pending.current)void action(pending.current,true);}}>Retry same event</button>}</div>
   {!active&&<small>Open or waiting linked test conversations only. Existing test events remain readable.</small>}
  </div>
  <small>Fixture text is illustrative; only the fixture reference is stored. Read is an internal EMS state, not a WhatsApp read receipt. No live webhook or provider requests.</small>
 </section>;
}

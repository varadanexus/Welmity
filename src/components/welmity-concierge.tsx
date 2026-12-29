'use client';
import {liveStatus} from '../lib/amity-status';
import {useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import Link from 'next/link';
import {classify,clinicalReply,isTopic,quickTopics,safeTerms,safety,topics,urgentReply} from '../lib/concierge-guide';
import type {Topic} from '../lib/concierge-guide';
import {cleanDraft,previewTopic} from '../lib/amity-ai-preview';
import {readChat,writeChat,clearChatStorage,publicChatMemory,type ChatSession} from '../lib/amity-chat-session';
import {useEdition,useCopy,editionHref} from './edition-context';
import {usePathname} from 'next/navigation';
import {isDirectory,conversationIntent,scopeFor,type Catalog,type SearchScope} from '../lib/amity-knowledge';
import {LiveKnowledge,useLiveKnowledge} from './amity-live-knowledge';
import {smallTalkReply} from '../lib/amity-small-talk';
import {localGreeting,detectScripts} from '../lib/amity-language';
import {clinicalNavigation,contactInvitation,declinedContact} from '../lib/amity-conversion';
import {clinicalDirectoryReply,isClinicalDirectoryReply,treatmentAdviceRequest} from '../lib/amity-care-navigation';
import {urgentMedicalWords} from '../lib/amity-medical';
import {recognizeMedical} from '../lib/amity-medical-client';
import {directoryAssistance} from '../lib/amity-directory-assistance';
import {defaultEngagement,validateEngagement,welcomeText,contactLabel,directoryMessage,callbackLabel,localDirectoryMessage,type Engagement} from '../lib/amity-engagement';
import AmityLeadForm from './amity-lead-form';
import {trackAmity} from '../lib/amity-analytics-client';
import {trackLive,type LiveEvent} from '../lib/amity-live';
import {followupIntent,immediateGuide,previousNavigation} from '../lib/amity-followup';
// AMITY_OPTIMIZATION_V1
// AMITY_MEDICAL_V1
// AMITY_CARE_NAV_V1
// AMITY_CONVERSION_V1
// AMITY_SAFETY_V1: raw social messages stay out of cloud requests.
// AMITY_CLOUD_V1
import styles from './welmity-concierge.module.css';
import {sandboxHeaders,type SandboxSettings} from '../lib/amity-sandbox-settings';
// AMITY AI — WELMITY care planning assistant.
const NAME='AMITY AI';
type Entry={id:number;role:'visitor'|'guide';text:string;topic?:Topic;draft?:string;scope?:SearchScope};
const welcome:Entry={id:0,role:'guide',text:'Hello! I’m AMITY AI, your healthcare concierge by WELMITY. I can help you explore treatment information, hospital profiles and practical care-planning resources. How can I help you today?'};
// AMITY_SESSION_V1
function tabStorage():Storage|null{try{return window.sessionStorage;}catch{return null;}}
function initialSession():ChatSession<Topic>{return {entries:[welcome],open:false,lastTopic:'unknown'};}
export default function WelmityConcierge({sandbox,onSandboxBusy,publicLive=false}:{sandbox?:SandboxSettings;onSandboxBusy?:(value:boolean)=>void;publicLive?:boolean}={}){
 const [diagnostic,setDiagnostic]=useState<{route:string;source:string;provider:string;reason:string;ms:number;medical:string;specialty:string;city:string;script:string}|null>(null);
 const isolated=!!sandbox;
 const navigationOnly=!isolated&&!publicLive;
 const [info,showInfo]=useState(false);
 const panel=useRef<HTMLElement>(null);
 const liveActivity=useRef(false);
 const [engagement,setEngagement]=useState<Engagement>(defaultEngagement);
 const storage=()=>isolated?null:publicLive?publicChatMemory:tabStorage();
 const [open,setOpen]=useState(isolated),[input,setInput]=useState(''),[entries,setEntries]=useState<Entry[]>([welcome]),[busy,setBusy]=useState(false),[aiUsed,setAiUsed]=useState(false);
 const launcher=useRef<HTMLButtonElement>(null),close=useRef<HTMLButtonElement>(null),bottom=useRef<HTMLDivElement>(null),sequence=useRef(0),pending=useRef(false),lastTopic=useRef<Topic>('unknown');
 const session=useRef<ChatSession<Topic>>(initialSession()),mounted=useRef(false);
 const route=usePathname(),edition=useEdition(),tr=useCopy();
 const localized=!!edition&&edition.lang!=='en';
 const clarify='Do you want to change the city, specialty or provider type? Please specify which one.';
 const invitation='If you’d prefer help planning your next step, you can explore our assistance options. It’s entirely up to you.';
 const pathname=edition?.root??route??'';
 const directoryRevision=entries.reduce((latest,e)=>e.role==='guide'&&isDirectory(e.topic)?e.id:latest,-1);
 const live=useLiveKnowledge(open&&directoryRevision>=0,pathname,directoryRevision);
 useEffect(()=>{
  mounted.current=true;
  const restored=readChat(storage(),{...initialSession(),open:isolated},isTopic,(publicLive||(process.env.NODE_ENV==='development'&&process.env.NEXT_PUBLIC_WELMITY_CONCIERGE_AI==='true'))?cleanDraft:()=>null);
  session.current=restored;sequence.current=restored.entries[restored.entries.length-1].id;lastTopic.current=restored.lastTopic;
  setEntries(restored.entries);setOpen(restored.open);setAiUsed(restored.entries.some(e=>!!e.draft));
  writeChat(storage(),restored);
  return()=>{mounted.current=false;};
 },[]);
 useEffect(()=>{if(open)close.current?.focus({preventScroll:true});},[open]);
 useEffect(()=>{if(!open||(!publicLive&&process.env.NODE_ENV!=='development'))return;const ac=new AbortController();void fetch('/api/amity-engagement',{cache:'no-store',signal:ac.signal}).then(r=>r.ok?r.json():null).then(v=>{if(!ac.signal.aborted)setEngagement(validateEngagement(v?.settings)??defaultEngagement)}).catch(()=>{if(!ac.signal.aborted)setEngagement(defaultEngagement)});return()=>ac.abort();},[open]);
 useEffect(()=>{if(!publicLive||!open)return;const ac=new AbortController();liveStatus().then(v=>{if(!ac.signal.aborted)liveActivity.current=v?.activity===true;}).catch(()=>{liveActivity.current=false});return()=>ac.abort();},[publicLive,open]);
 useEffect(()=>{if(open&&entries.length>1)bottom.current?.scrollIntoView({block:'nearest'});},[entries,open,busy,info]);
 function commit(next:ChatSession<Topic>){if(!mounted.current)return;session.current=next;writeChat(storage(),next);}
 function setPanelOpen(value:boolean){if(!mounted.current)return;setOpen(value);commit({...session.current,open:value});}
 useEffect(()=>{
  const node=panel.current,view=window.visualViewport;
  if(!open||isolated||!node||!view)return;
  const resize=()=>{node.style.setProperty('--room',view.height+'px');node.parentElement?.style.setProperty('--keyboard',Math.max(0,innerHeight-view.height-view.offsetTop)+'px')};
  resize();view.addEventListener('resize',resize);view.addEventListener('scroll',resize);
  return()=>{view.removeEventListener('resize',resize);view.removeEventListener('scroll',resize)};
 },[open,isolated]);
 function hide(){showInfo(false);setPanelOpen(false);requestAnimationFrame(()=>launcher.current?.focus({preventScroll:true}))}
 function minimise(){
  if(!panel.current||matchMedia('(prefers-reduced-motion: reduce)').matches)return hide();
  panel.current.animate([{opacity:1},{opacity:0,transform:'translateY(10px) scale(.97)'}],{duration:150}).onfinish=hide;
 }
 const links=pathname==='/why-india'?[['Explore healthcare in India','#care'],['Compare treatment costs','#costs'],['Understand accreditation','#quality'],['Plan my journey','/plan']]:[['Explore treatments','/treatments'],['Find a hospital','/compare'],['Estimate treatment costs','/cost-planner'],['Get a second opinion','/second-opinion'],['Plan my travel','/travel-support'],['Speak to our team','/contact'],['Why India','/why-india']];
 function append(role:Entry['role'],text:string,topic?:Topic,draft?:string,scope?:SearchScope){
  if(!mounted.current)return;
  const next=[...session.current.entries,{id:++sequence.current,role,text,topic,draft,scope}].slice(-40);
  commit({...session.current,entries:next,lastTopic:lastTopic.current});setEntries(next);
 }
 function clearConversation(){
  if(pending.current||!mounted.current)return;
  clearChatStorage(storage());setDiagnostic(null);sequence.current=0;lastTopic.current='unknown';
  const next={...initialSession(),open:session.current.open};commit(next);setEntries(next.entries);setInput('');setAiUsed(false);
 }
 async function submit(raw:string,choice?:Topic){
  if(navigationOnly)return;
  const text=raw.trim();if(!text||pending.current||!mounted.current)return;pending.current=true;onSandboxBusy?.(true);setInput('');
  trackAmity(session.current.entries.some(e=>e.role==='visitor')?'next_turn':'first_turn',isolated);
  if(publicLive&&liveActivity.current)trackLive(session.current.entries.some(e=>e.role==='visitor')?'next_turn':'first_turn');
  let liveOutcome:LiveEvent='local_reply';
  const started=performance.now();let testRoute='approved guide',testSource='local',testProvider='—',testReason='',testMedical='—';
  const record=(v:Record<string,unknown>)=>{if(!isolated)return;testRoute=typeof v.mode==='string'?v.mode:'guide';testSource=typeof v.source==='string'?v.source:'local';testProvider=typeof v.provider==='string'?v.provider:'—';testReason=typeof v.reason==='string'?v.reason:'';};
  const aiHeaders={'Content-Type':'application/json',...(sandbox?sandboxHeaders(sandbox):{})};
  // Exact messages remain in the browser tab; local terminology lookup may receive text on the WELMITY server during fictional tests.
  append('visitor',raw);
  let guard=safety(text)??(treatmentAdviceRequest(text)?'clinical':null);
  if(urgentMedicalWords(text))guard='urgent';
  try {
   if(guard==='urgent'){liveOutcome='safety_reply';testRoute='emergency safety';append('guide',urgentReply);return;}
   // Medical recognition uses the private browser fallback or explicit fictional loopback testing; no external terminology calls.
   setBusy(true);
   const recognized=choice?null:await recognizeMedical(text);
   if(!mounted.current)return;
   if(recognized){guard='clinical';testMedical=recognized.kind+(recognized.specialty?' · '+recognized.specialty:'');}
   if(guard==='clinical'&&localized){liveOutcome='safety_reply';append('guide',clinicalReply);return;}
   if(guard==='clinical'){liveOutcome=recognized?'medical_reply':'safety_reply';testRoute='clinical navigation';
    const declined=declinedContact(text)||session.current.entries.some(e=>e.role==='visitor'&&declinedContact(e.text));
    setBusy(true);const readyAt=Date.now()+1000;
    let catalog:Catalog|null=null;
    try{const r=await fetch('/api/amity-public-knowledge',{cache:'no-store',signal:AbortSignal.timeout(7000)});if(r.ok)catalog=await r.json() as Catalog;}catch{/* no fabricated listings */}
    const scope=scopeFor(text,'hospitals',undefined,undefined,catalog);
    // Do not use a provider name from a clinical narrative as a cross-directory constraint.
    const clinicalScope:SearchScope={specialty:recognized?recognized.specialty:scope.specialty,city:scope.city};
    const reply=clinicalDirectoryReply(text,clinicalScope,declined);
    const remaining=readyAt-Date.now();if(remaining>0)await new Promise<void>(resolve=>setTimeout(resolve,remaining));
    if(!mounted.current)return;
    if(reply){lastTopic.current='hospitals';append('guide',reply,'hospitals',undefined,clinicalScope);}
    else if(recognized)append('guide',declined?clinicalReply:clinicalNavigation(text),declined?undefined:'opinion');
    else append('guide',declined?clinicalReply:clinicalNavigation(text),declined?undefined:'opinion');
    return;
   }
   setBusy(true);
   const readyAt=Date.now()+1000;
   if(localized&&declinedContact(text)){append('guide','No contact will be requested.');return;}
   if(localized&&/^(?:merci|thanks|gracias|obrigad[oa]|شكرا|धन्यवाद|شکریہ|ধন্যবাদ|спасибо|asante)[.! ]*$/iu.test(text)){append('guide','Thank you. Choose a topic to continue.');return;}
   const words=safeTerms(text);const previous=previousNavigation(session.current.entries)??'unknown';
   let topic=choice??classify(words);let draft:string|undefined;let scope:SearchScope|undefined;
   const pause=async()=>{const remaining=readyAt-Date.now();if(remaining>0)await new Promise<void>(resolve=>setTimeout(resolve,remaining));};
   const previousGuide=[...session.current.entries].reverse().find(e=>e.role==='guide')?.text;
   const followup=choice?null:followupIntent(text,previewTopic(previous)?previous:undefined);
   if(followup?.kind==='clinical'){liveOutcome='safety_reply';testRoute='contextual clinical safety';await pause();append('guide',clinicalReply);return;}
   if(followup?.kind==='clarify'){testRoute='context clarification';await pause();append('guide',localized?clarify:followup.text);return;}
   if(followup?.kind==='topic'){topic=followup.topic;testRoute='contextual navigation';}
   const reviewedGreeting=choice?null:localGreeting(text);
   if(reviewedGreeting){testRoute='reviewed multilingual greeting';await pause();if(mounted.current)append('guide',localized?edition?.words['amity.welcome']||topics.unknown.answer:reviewedGreeting);return;}
   const socialReply=choice||followup?.kind==='topic'?null:smallTalkReply(text,previousGuide);
   const naturalChat=async():Promise<string|null>=>{return null;}; // local social fallback only
   if(socialReply){testRoute='social conversation';const natural=await naturalChat();await pause();append('guide',localized?topics.unknown.answer:natural??socialReply);return;}
   const preceding=immediateGuide(session.current.entries) as Entry|undefined;
   const priorTopic=preceding&&isDirectory(preceding.topic)?preceding.topic:undefined;
   let catalog:Catalog|null=null;
   if(isDirectory(topic)||topic==='unknown'||priorTopic){
    try{const response=await fetch('/api/amity-public-knowledge',{cache:'no-store',signal:AbortSignal.timeout(7000)});if(response.ok)catalog=await response.json() as Catalog;}catch{/* directory cards report availability separately */}
   }
   if(!mounted.current)return;
   const intent=conversationIntent(text,topic,choice,priorTopic,catalog);
   if(intent.unresolved&&topic==='unknown'){await pause();append('guide','Do you want to change the city, specialty or provider type? Please specify which one.');return;}
   if(isTopic(intent.topic))topic=intent.topic;
   if(!choice&&topic==='unknown'&&/^(what next|tell me more|how does it work|more details|and then|what about that)[?.! ]*$/i.test(text)&&previewTopic(previous))topic=previous;
   if(isDirectory(topic)){
    testRoute='directory navigation';
    const precedingIndex=preceding?session.current.entries.findIndex(e=>e.id===preceding.id):-1;
    const oldVisitor=precedingIndex>0?session.current.entries[precedingIndex-1]:undefined;
    const inherited=preceding?.scope??(priorTopic&&oldVisitor?.role==='visitor'?scopeFor(oldVisitor.text,priorTopic,undefined,undefined,catalog):undefined);
    scope=scopeFor(text,topic,priorTopic,inherited,catalog,choice);
   }

   if(!choice&&topic==='unknown'){const natural=await naturalChat();if(natural){await pause();append('guide',natural);return;}}
   if(!localized&&(!sandbox||sandbox.cloud)&&previewTopic(topic)&&(publicLive||isolated&&sandbox?.cloud&&process.env.NODE_ENV==='production'||(process.env.NODE_ENV==='development'&&process.env.NEXT_PUBLIC_WELMITY_CONCIERGE_AI==='true'))){
    try{const r=await fetch('/api/welmity-concierge',{method:'POST',headers:aiHeaders,body:JSON.stringify({topic,...(previewTopic(previous)?{previous}:{})}),signal:AbortSignal.timeout(17000)});const v=await r.json();record(v);if(r.ok){const safe=cleanDraft(v.draft);if(v.mode==='ai-preview'&&v.topic===topic&&safe){draft=safe;liveOutcome=v.source==='cache'?'cached_reply':'model_reply';if(mounted.current)setAiUsed(true);}}}catch{/* approved guide remains available */}
   }
   const remaining=readyAt-Date.now();
   if(remaining>0)await new Promise<void>(resolve=>setTimeout(resolve,remaining));
   if(!mounted.current)return;
   if(previewTopic(topic))lastTopic.current=topic;
   append('guide',topics[topic].answer,topic,draft,scope);
  }finally{pending.current=false;if(mounted.current){if(session.current.entries.at(-1)?.role==='guide'){trackAmity('reply_completed',isolated);if(publicLive&&liveActivity.current)trackLive(liveOutcome);}setBusy(false);onSandboxBusy?.(false);if(isolated){const last=session.current.entries.at(-1);setDiagnostic({route:testRoute,source:testSource,provider:testProvider,reason:testReason,ms:Math.round(performance.now()-started),medical:testMedical,script:detectScripts(text).join(', '),specialty:last?.scope?.specialty??'—',city:last?.scope?.city??'—'});}}}
 }
 function onSubmit(e:FormEvent<HTMLFormElement>){e.preventDefault();void submit(input);}
 return <aside className={isolated?styles.root+' '+styles.sandboxRoot:styles.root} aria-label={NAME} onKeyDown={e=>{if(e.key==='Escape'&&open&&!isolated)hide();}}>
 {open&&<section ref={panel} id="welmity-concierge-panel" className={styles.panel} role="region" aria-label={tr('Conversation')}>
 <header className={styles.header}><span className={styles.mark}><SymbolIcon name="headset"/></span><div><strong><bdi dir="ltr" translate="no">{NAME}</bdi></strong><small>{tr('Your medical travel concierge')}</small></div>
 <button aria-label={tr('AMITY information')} aria-expanded={info} onClick={()=>showInfo(!info)}><SymbolIcon name="info" size={19}/></button>
 {!isolated&&<><button onClick={minimise} aria-label={tr('Minimise AMITY AI')}><SymbolIcon name="minus" size={19}/></button><button ref={close} onClick={hide} aria-label={tr('Close AMITY AI')}><SymbolIcon name="x" size={19}/></button></>}</header>
 {info?<div className={styles.about}>
 <div className={styles.notice}>General information only. {publicLive?'Chat history is kept in this browser tab and survives refresh when browser storage is available. Clear chat on shared devices.':isolated?'Sandbox history is temporary and isolated.':'Chat history is kept in this browser tab.'} Do not share medical reports, symptoms or personal details. Use Clear chat to remove it. <a href="/amity-medical/ATTRIBUTION.txt" target="_blank" rel="noopener noreferrer">Terminology sources</a>.</div>
 <p>{tr("AMITY offers navigation, not medical advice. For emergencies, contact local emergency services.")}</p>
 {navigationOnly&&<p>{tr('Messaging is unavailable. Use the links below.')}</p>}
 {isolated&&<p>Use fictional questions only. Local terminology lookup may process your question. Cloud navigation uses categories, not chat history.</p>}
 <a href="/privacy">{edition?.words.privacy??'Privacy'}</a> · <button disabled={busy} onClick={()=>{clearConversation();showInfo(false);close.current?.focus()}}>{tr("Clear chat")}</button></div>:<>
 <div className={styles.log} role="log" aria-live="polite" aria-label={tr('Conversation')}>{entries.map((e,i)=>{const question=i>0&&entries[i-1].role==='visitor'?entries[i-1].text:'';const dual=e.topic==='hospitals'&&isClinicalDirectoryReply(e.text);const help=e.role==='guide'&&isDirectory(e.topic)?directoryAssistance(live.catalog,live.status,dual?['hospitals','doctors']:[e.topic],dual?'':question,e.scope):null;const declined=entries.slice(0,i+1).some(x=>x.role==='visitor'&&declinedContact(x.text));return <div key={e.id} className={e.role==='guide'?styles.guide:styles.visitor}>{!localized&&e.draft&&<div style={{borderBottom:'1px solid #c2d3d9',marginBottom:8,paddingBottom:8}}><small><strong>{publicLive?'AI-generated navigation summary · check the approved guide below':'AI-generated summary · not medically reviewed'}</strong></small><p>{e.draft}</p><small><strong>Approved WELMITY guide</strong></small></div>}<p dir="auto">{e.id===0&&e.role==='guide'?(isolated?welcomeText(engagement):edition?.words['amity.welcome']||<><strong>Hello, I’m AMITY!</strong><br/>I’m WELMITY’s AI-powered medical travel concierge, here to help you explore treatment options, understand costs, compare hospitals and plan your healthcare journey to India.<br/><br/>How can I assist you today?</>):e.role==='guide'?(localized&&isClinicalDirectoryReply(e.text)?tr(clinicalReply):tr(e.text)):e.text==='Please do not contact me.'?tr(e.text):e.text}</p>{e.role==='guide'&&isDirectory(e.topic)&&(e.topic==='hospitals'&&isClinicalDirectoryReply(e.text)?<>{e.scope?.specialty?<><LiveKnowledge heading="Hospitals" catalog={live.catalog} status={live.status} topic="hospitals" scope={e.scope} question=""/><LiveKnowledge heading="Doctors & specialists" catalog={live.catalog} status={live.status} topic="doctors" scope={e.scope} question=""/><Link href="/doctors">{tr(topics.doctors.link)} →</Link></>:<p>{tr(topics.hospitals.answer)}</p>}</>:<LiveKnowledge catalog={live.catalog} status={live.status} topic={e.topic} scope={e.scope} question={i>0&&entries[i-1].role==='visitor'?entries[i-1].text:''}/>)} {/* AMITY_LEAD_CAPTURE_V1 */}{e.topic&&(topics[e.topic].href==='/contact'?(!declined&&i===entries.length-1&&e.text!==urgentReply&&<AmityLeadForm label='Request assistance' sandbox={isolated}/>):<Link href={editionHref(edition,topics[e.topic].href)}>{tr(topics[e.topic].link)} →</Link>)}{help&&!declined?<div style={{marginTop:10,paddingTop:9,borderTop:'1px solid #c2d3d9'}}><p style={{margin:'0 0 8px'}}>{localized?tr(invitation):process.env.NODE_ENV==='development'?localDirectoryMessage(engagement):directoryMessage(engagement)}</p>{i===entries.length-1&&<AmityLeadForm label={contactLabel(engagement)} sandbox={isolated}/>} </div>:!help&&!declined&&contactInvitation(entries,i,engagement)&&<div style={{marginTop:10,paddingTop:9,borderTop:'1px solid #c2d3d9'}}>{!isClinicalDirectoryReply(e.text)&&<p style={{fontSize:12,margin:'0 0 7px'}}>{tr("If you’d prefer help planning your next step, you can explore our assistance options. It’s entirely up to you.")}</p>}{i===entries.length-1&&<AmityLeadForm label={contactInvitation(entries,i,engagement)??'Request assistance'} sandbox={isolated}/>} </div>}</div>})}{busy&&<div className={styles.typing} role="status"><span className={styles.typingDots} aria-hidden="true"><i/><i/><i/></span><span>{tr('AMITY AI is typing…')}</span></div>}{localized&&!navigationOnly&&<div className={styles.quick}>{quickTopics.map(t=><button type="button" key={t} disabled={busy} onClick={()=>void submit(tr(topics[t].label),t)}>{tr(topics[t].label)}</button>)}<button type="button" disabled={busy} onClick={()=>void submit('Please do not contact me.')}>{tr('Please do not contact me.')}</button></div>}{!isolated&&<nav className={styles.actions} aria-label={tr('Quick actions')}>{links.map(([title,url])=><a key={url} href={editionHref(edition,url)} onClick={hide}>{tr(title)}</a>)}</nav>}<div ref={bottom}/></div>
 {isolated&&<div className={styles.quick} aria-label="Quick topics">{quickTopics.map(t=><button type="button" key={t} disabled={busy} onClick={()=>void submit(topics[t].href==='/contact'&&!isolated?'Contact options':topics[t].label,t)}>{topics[t].href==='/contact'&&!isolated?'Contact options':topics[t].label}</button>)}</div>}
 {isolated&&<small>Use fictional questions only. No personal details.</small>}
 <form onSubmit={onSubmit} className={styles.form}><textarea rows={2} disabled={navigationOnly} aria-label={tr('General care planning question')} placeholder={tr('Ask AMITY about your healthcare journey…')} maxLength={240} autoComplete="off" value={input} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit()}}} onChange={e=>setInput(e.target.value)}/><button type="submit" disabled={navigationOnly||busy||!input.trim()} aria-label={tr('Send question')}><SymbolIcon name="send" size={19}/></button></form>
 <div className={styles.footer}>{localized?tr('Topic navigation only. Free conversation is unsupported. Some replies are in English. Do not share medical reports.'):'Please do not share medical reports.'}</div></>}
 </section>}
 {!isolated&&<Welcome open={open}/>}{!isolated&&<button ref={launcher} type="button" className={styles.launcher} aria-expanded={open} aria-controls={open?'welmity-concierge-panel':undefined} onClick={()=>open?hide():setPanelOpen(true)}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M20 11.5a8 8 0 0 1-8 8H5l1.5-3.5A8 8 0 1 1 20 11.5Z"/><path d="M9 10h6M9 13.5h4"/></svg>{tr(open?'Close AMITY AI':'Ask AMITY AI')}</button>}
 {isolated&&<section className={styles.sandboxDiagnostics} aria-label="Test diagnostics"><strong>Latest response diagnostics</strong>{diagnostic?<><p>Route: {diagnostic.route} · Source: {diagnostic.source}</p><p>Provider: {diagnostic.provider} · Elapsed: {diagnostic.ms} ms (includes typing delay)</p><p>Medical recognition: {diagnostic.medical}</p><p>Writing script: {diagnostic.script}</p><p>Specialty: {diagnostic.specialty} · City: {diagnostic.city}</p>{diagnostic.reason&&<p>Fallback reason: {diagnostic.reason}</p>}<p>Directory: {directoryRevision<0?'Not requested':live.status}</p></>:<p>Send a fictional message to inspect the result.</p>}</section>}
 </aside>;
}
import {SymbolIcon} from './symbol';
import {Welcome} from './welcome';

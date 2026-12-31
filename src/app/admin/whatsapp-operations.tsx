'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useRef,useState} from 'react';
import {featureNames,messagingKeys,limitKeys,validSettings,budgetRestriction,type Feature,type Release,type Settings} from '../../lib/admin/whatsapp-live-controls';
import type {BudgetSnapshot} from '../../lib/admin/whatsapp-live-budget-model';
import {whatsappPageHref} from '../../lib/admin/whatsapp-pages';
import WhatsAppRehearsalControls from './whatsapp-rehearsal-controls';
import WhatsAppLiveBudget,{BudgetIndicators} from './whatsapp-live-budget';
import {parseBudgetInput} from '../../lib/admin/whatsapp-live-budget-model';
import WhatsAppLiveUsage from './whatsapp-live-usage';
import WhatsAppLiveRetention from './whatsapp-live-retention';
import WhatsAppLiveDispatchReview from './whatsapp-live-dispatch-review';
import WhatsAppLiveRolePermissions from './whatsapp-live-role-permissions';
import './whatsapp-operations.css';
import CampaignOperations from './whatsapp-campaign-operations';
import {OperationReview,Allocation} from './whatsapp-operation-review';

const tabs={overview:'Overview',messaging:'Messaging Controls',campaigns:'Campaigns',limits:'Limits & Budget',templates:'Templates',attachments:'Attachments & Storage',security:'Security & Compliance',activity:'Activity & Audit',advanced:'Advanced & Diagnostics'};
type Tab=keyof typeof tabs;
const labels={master_enabled:'Master live messaging',inbound_enabled:'Inbound messaging',outbound_enabled:'Outbound messaging (turn off to pause)',freeform_enabled:'Free-form messaging',template_enabled:'Approved template messaging',inbound_attachments_enabled:'Inbound attachments',outbound_attachments_enabled:'Outbound attachments',daily_limit_enabled:'Enforce global daily limit',recipient_limit_enabled:'Enforce recipient daily limit',budget_enabled:'Enforce monthly budget'};
const keyFeatures:Partial<Record<keyof Settings,Feature>>={inbound_enabled:'inbound',outbound_enabled:'outbound',freeform_enabled:'freeform',template_enabled:'template',inbound_attachments_enabled:'inboundMedia',outbound_attachments_enabled:'outboundMedia'};
const endpoint='/api/welmity-whatsapp-live';
const time=(v:string|null)=>v?new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST':'No evidence recorded';
const cost=(v:number|null)=>v===null?'Not configured':(v/10000).toLocaleString('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:4});
type State={effective:boolean;enabled:boolean;configured:boolean;deploymentEnabled:boolean;reasons:string[]};
type Snapshot={control:Release;features:Record<Feature,State>;budget:BudgetSnapshot;dayReset:string;monthReset:string;retentionDays:number;callbackStatus:boolean;callbackConfigured:boolean;providerConfigured:boolean;driveConfigured:boolean;driveEnabled:boolean;trashEnabled:boolean;
 metrics:{dailyUsed:number;lastInbound:string|null;lastOutbound:string|null;lastFreeform:string|null;lastTemplate:string|null;lastInboundMedia:string|null;lastOutboundMedia:string|null;uploadIssues:number;stagingCandidates:number;pausedToday:number};
 templates:{purpose:string;mapped:boolean;verified:boolean;verifiedAt:string|null}[];errors:{type:string;status:string;at:string}[]};
type Entry={id:string;actor:string;setting:string;previous:unknown;value:unknown;at:string;revision:number;outcome:string};
const selected=():Tab=>{const tab=new URLSearchParams(location.search).get('section');return tab&&Object.hasOwn(tabs,tab)?tab as Tab:'overview'};
const settings=(c:Release):Settings=>{const {revision,real_contacts_enabled,...rest}=c;return rest;};
async function request(view:string,signal:AbortSignal){const r=await fetch(endpoint+'?view='+view,{cache:'no-store',signal});const v=await r.json();if(!r.ok)throw Error(v.error??'Live operations unavailable.');return v;}

type Management={revision:number;infrastructure:boolean;application:boolean;history:Entry[]};
const managementEndpoint='/api/welmity-whatsapp-templates';
function TemplateManagement({blocked,changed}:{blocked:boolean;changed:()=>void}){
 const [control,set]=useState<Management|null>(null),[busy,wait]=useState(true),[error,fail]=useState('');
 useEffect(()=>{
  const ac=new AbortController();
  fetch(managementEndpoint+'?view=management',{cache:'no-store',signal:ac.signal}).then(async r=>{
   const v=r.ok?await r.json():null;if(!ac.signal.aborted)set(v);
  }).catch(()=>{}).finally(()=>{if(!ac.signal.aborted)wait(false)});
  return ()=>ac.abort();
 },[]);
 async function toggle(){
  if(!control||busy||blocked)return;
  const enabled=!control.application;
  if(enabled&&!window.confirm('Enable Template Creation & Approval when infrastructure permits? Each submission still requires owner review. No message will be sent.'))return;
  wait(true);fail('');
  try{
   const r=await fetch(managementEndpoint,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','X-Welmity-Action':'template-control'},body:JSON.stringify({revision:control.revision,enabled,confirm:enabled})});
   if(!r.ok)throw Error(r.status===409?'Settings changed elsewhere. Refresh before continuing.':'Change not verified. Refresh before retrying.');
   set(await r.json());changed();
  }catch(e){set(null);fail((e as Error).message)}finally{wait(false)}
 }
 const latest=control?.history[0],effective=control?.infrastructure===true&&control.application===true;
 return <section className="wk-panel" aria-label="Template Management"><h2>Template Management</h2>
  <p>Allow owner-reviewed business templates to be created in Twilio and submitted for WhatsApp approval. This never authorizes messaging. Disabling stops new writes, not requests already transmitted.</p>
  <label className="woc-switch"><span><strong>Template Creation &amp; Approval</strong><small>Local drafts, sync and read-only reconciliation stay available.</small></span>
   <input type="checkbox" role="switch" checked={control?.application===true} disabled={!control||blocked||busy} onChange={toggle}/></label>
  <p>Infrastructure capability: <b>{!control?'Unverified':control.infrastructure?'Enabled':'Disabled'}</b></p>
  <strong role="status" className={'woc-state '+(effective&&!busy?'green':'grey')}>{busy?'Verifying settings…':!control?'Unavailable — configuration could not be verified.':!control.infrastructure?'Unavailable — infrastructure capability disabled.':effective?'Template creation and approval enabled.':'Disabled by Operations Control.'}</strong>
  {blocked&&<p>Save or cancel other control changes first.</p>}{error&&<p role="alert">{error}</p>}
  {control&&<><p>Last modified: {latest?time(latest.at):'Never'} · By: {latest?.actor??'System default'}</p>
   <details><summary>Recent changes</summary>{latest?<ul className="woc-audit">{control.history.map(a=><li key={a.id}>{String(a.previous)} → {String(a.value)}<small>{a.actor} · {time(a.at)} · Revision {a.revision} · {a.outcome}</small></li>)}</ul>:<p>No changes recorded yet.</p>}</details></>}
 </section>;
}

import type {CommandActor} from './command-navigation';
import {permitsCommunication,type CommunicationAction} from '../../lib/admin/communication-access';
type Controls={revision:number;outbound:boolean;daily:number;personal:number;dailyEnabled:boolean;personalEnabled:boolean};
type Budget={revision:number;month:string;cap:number;used:number;reservations:number;enforced:boolean};
type Report={dispatch_day:string;status:string;n:number};
function LimitFields({daily,personal,change,max}:{daily:number;personal:number;change:(key:'daily_limit'|'recipient_daily_limit',value:number)=>void;max?:Controls}){
 return <div className="woc-grid"><label>Global dispatches per day<input required type="number" min={1} max={max?.daily??100000} value={daily||''} onChange={e=>change('daily_limit',Number(e.target.value))}/></label><label>Dispatches per recipient per day<input required type="number" min={1} max={max?Math.min(max.personal,daily):10000} value={personal||''} onChange={e=>change('recipient_daily_limit',Number(e.target.value))}/></label></div>;
}
function ControlSwitch({title,checked,detail,change}:{title:string;checked:boolean;detail?:string;change?:(on:boolean)=>void}){
 return <label className="woc-switch"><span><strong>{title}</strong>{detail&&<small>{detail}</small>}</span><input type="checkbox" role="switch" disabled={!change} checked={checked} onChange={e=>change?.(e.target.checked)}/></label>;
}
export default function WhatsAppOperations({staff}:{staff?:CommandActor}){
 return <Operations key={staff?JSON.stringify([staff.id,staff.permissions]):'owner'} staff={staff}/>;
}
function Operations({staff}:{staff?:CommandActor}){
 const [tab,setTab]=useState<Tab>('overview'),[data,setData]=useState<Snapshot|null>(null),[draft,setDraft]=useState<Settings|null>(null),[reload,refresh]=useState(0),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[audit,setAudit]=useState<Entry[]|null>(null),[auditError,setAuditError]=useState(false),[rehearsal,setRehearsal]=useState(false);
 const [review,stage]=useState<{description:React.ReactNode;apply:()=>void}>(),[allocation,setAllocation]=useState('');
 const can=(key:CommunicationAction)=>!!staff&&permitsCommunication(staff,key);
 const sections=(Object.keys(tabs) as Tab[]).filter(k=>!staff||k==='overview'||k==='messaging'&&can('whatsapp-operations.controls')||k==='limits'&&(can('whatsapp-operations.controls')||can('whatsapp-operations.budget'))||k==='activity'&&can('whatsapp-operations.analytics'));
 const current=sections.includes(tab)?tab:'overview';
 const [control,setControl]=useState<Controls>(),[budget,setBudget]=useState<Budget>(),[reports,setReports]=useState<Report[]>(),[limits,setLimits]=useState({daily:0,personal:0});
 const pending=useRef<AbortController|null>(null);
 async function scoped(key:CommunicationAction,signal:AbortSignal,fields?:object){
  if(!can(key))throw Error();const r=await fetch('/api/welmity-whatsapp-assigned',{method:'POST',credentials:'same-origin',cache:'no-store',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({...fields,key,confirm:!!fields})});
  if(!r.ok)throw Error();return r.json();
 }
 useSnapshotRead(silent=>{if(!staff)return;const ac=new AbortController();if(!silent)setControl(undefined);if(!silent)setBudget(undefined);if(!silent)setReports(undefined);if(!silent)setError('');
  const reads:Promise<void>[]=[];
  if(can('whatsapp-operations.controls')&&current!=='activity')reads.push(scoped('whatsapp-operations.controls',ac.signal).then((v:Controls)=>{if(!ac.signal.aborted){setControl(v);setLimits({daily:v.daily,personal:v.personal})}}));
  if(can('whatsapp-operations.budget')&&['overview','limits'].includes(current))reads.push(scoped('whatsapp-operations.budget',ac.signal).then((v:Budget)=>{if(!ac.signal.aborted){setBudget(v);setAllocation(String(v.cap/10000))}}));
  if(can('whatsapp-operations.analytics')&&['overview','activity'].includes(current))reads.push(scoped('whatsapp-operations.analytics',ac.signal).then((v:Report[])=>{if(!ac.signal.aborted)setReports(v)}));
  void Promise.allSettled(reads).then(out=>{if(!silent&&!ac.signal.aborted&&out.some(v=>v.status==='rejected'))setError('Some controls are unavailable. Check access and refresh.')});return()=>ac.abort();
 },[staff,current,reload],'whatsapp',!busy&&!review&&(!control||limits.daily===control.daily&&limits.personal===control.personal)&&(!budget||allocation===String(budget.cap/10000))&&(!data||!draft||JSON.stringify(draft)===JSON.stringify(settings(data.control))));
 useEffect(()=>()=>pending.current?.abort(),[]);
 function saveScoped(key:CommunicationAction,fields:object,description:string){
  if(!staff||pending.current||!can(key))return;
  stage({description,apply:async()=>{
   if(!can(key)||pending.current)return;
  const ac=new AbortController();pending.current=ac;setBusy(true);setNotice('');
  try{await scoped(key,ac.signal,fields);if(!ac.signal.aborted)setNotice('Live settings saved.')}
  catch{if(!ac.signal.aborted)setNotice('Change not confirmed. Check the current revision and recent sign-in before retrying.')}
  finally{pending.current=null;if(!ac.signal.aborted){setBusy(false);readAgain()}}
  }});
 }
 useEffect(()=>{const sync=()=>setTab(selected());sync();window.addEventListener('popstate',sync);return()=>window.removeEventListener('popstate',sync);},[]);
 useSnapshotRead(silent=>{if(staff)return;const ac=new AbortController();request('operations',ac.signal).then((v:Snapshot)=>{if(!ac.signal.aborted){if(!validSettings(settings(v.control)))throw Error('Invalid live controls snapshot.');setData(v);setDraft(settings(v.control));}}).catch(e=>{if(silent)return;if(!ac.signal.aborted)setError(e.message);});return()=>ac.abort();},[reload,staff],'whatsapp',!busy&&!review&&(!control||limits.daily===control.daily&&limits.personal===control.personal)&&(!budget||allocation===String(budget.cap/10000))&&(!data||!draft||JSON.stringify(draft)===JSON.stringify(settings(data.control))));
 useSnapshotRead(silent=>{if(staff||tab!=='activity')return;const ac=new AbortController();setAuditError(false);request('configuration_audit',ac.signal).then(v=>{if(!ac.signal.aborted)setAudit(v);}).catch(()=>{if(silent)return;if(!ac.signal.aborted)setAuditError(true);});return()=>ac.abort();},[tab,reload,staff],'whatsapp',!busy&&!review&&(!control||limits.daily===control.daily&&limits.personal===control.personal)&&(!budget||allocation===String(budget.cap/10000))&&(!data||!draft||JSON.stringify(draft)===JSON.stringify(settings(data.control))));
 const dirty=!!(data&&draft&&JSON.stringify(draft)!==JSON.stringify(settings(data.control)));
 const change=<K extends keyof Settings,>(k:K,v:Settings[K])=>setDraft(s=>s&&({...s,[k]:v}));
 function readAgain(){setError('');setData(null);refresh(n=>n+1);}
 async function mutate(action:Record<string,unknown>){
  if(staff||busy)return;setBusy(true);setError('');setNotice('');
  try{const r=await fetch(endpoint,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)});const v=await r.json();if(!r.ok)throw Error(v.error??'Change rejected.');
   const results:Record<string,string>={empty:'No eligible staged upload.',cleanup_deferred:'Staging key removed. Drive trash disabled.',cleanup_no_file:'Staging cleared; no Drive file was reserved.'};
   setNotice(action.action==='save_controls'?'Live settings saved.':results[v.result]??'Cleanup not confirmed. Review storage state before retrying.');readAgain();
  }catch(e){setError(e instanceof Error?e.message:'Result unavailable. Refresh before retrying.');}finally{setBusy(false);}
 }
 function toggle(k:typeof messagingKeys[number]|typeof limitKeys[number]){const f=keyFeatures[k],state=f&&data?.features[f];return <ControlSwitch key={k} title={labels[k]} checked={draft![k]} detail={state?state.effective?'Effective now':state.reasons.join(' · '):undefined} change={v=>change(k,v)}/>}
 const limitsDirty=!!control&&(!control.dailyEnabled||!control.personalEnabled||control.daily!==limits.daily||control.personal!==limits.personal);
 function reviewOwner(){if(staff||!data||!draft||!validSettings(draft))return;
  stage({description:<><p>Disabling inbound prevents messages arriving during the pause from reaching the inbox.</p><ul>{Object.entries(draft).filter(([k,v])=>settings(data.control)[k as keyof Settings]!==v).map(([k,v])=><li key={k}>{k.replaceAll('_',' ')}: {String(settings(data.control)[k as keyof Settings])} → {String(v)}</li>)}</ul></>,apply:()=>void mutate({action:'save_controls',revision:data.control.revision,settings:draft,confirm:true})});
 }
 const save=<div className="woc-actions"><span>{(staff?limitsDirty:dirty)?'Unsaved changes':'No unsaved changes'}</span><button className="wa-secondary" type="button" disabled={!(staff?limitsDirty:dirty)||busy} onClick={()=>{if(staff&&control)setLimits({daily:control.daily,personal:control.personal});else if(data)setDraft(settings(data.control))}}>Cancel changes</button><button className="wwa-primary" type={staff?'submit':'button'} disabled={busy||(staff?!limitsDirty:!dirty||!validSettings(draft))} onClick={staff?undefined:reviewOwner}>Review and save</button></div>;
 const observed=(f:Feature)=>data?.metrics[({inbound:'lastInbound',outbound:'lastOutbound',freeform:'lastFreeform',template:'lastTemplate',inboundMedia:'lastInboundMedia',outboundMedia:'lastOutboundMedia'} as const)[f]]??null;
 return <section className="wc-home wk-overview wcom wwa woc">
  <header className="wc-page-heading"><div><span className="wc-kicker">WELMITY · LIVE OPERATIONS</span><h1>WhatsApp Operations Control</h1><p>Operational messages and WhatsApp authentication share outbound controls, daily limits and the monthly reservation budget.</p></div></header>
  <nav aria-label="Operations sections" className="woc-tabs">{sections.map(k=><a key={k} href={whatsappPageHref('whatsapp-operations')+'&section='+k} aria-current={current===k?'page':undefined} onClick={e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();history.pushState(null,'',e.currentTarget.href);setTab(k);}}>{tabs[k]}</a>)}
   <select aria-label="Operations section" value={current} onChange={e=>{const k=e.target.value as Tab;history.pushState(null,'',whatsappPageHref('whatsapp-operations')+'&section='+k);setTab(k)}}>{sections.map(k=><option key={k} value={k}>{tabs[k]}</option>)}</select></nav>
  {error&&<p className="wa-error" role="alert">{error}</p>}{notice&&<p className="wwa-success" role="status">{notice}</p>}
  {!data&&!error&&!budget&&!control&&!reports&&<div className="woc-skeleton" role="status">Loading live controls…</div>}
  {review&&<OperationReview back={()=>stage(undefined)} apply={()=>{stage(undefined);review.apply()}}>{review.description}</OperationReview>}
  {current==='messaging'&&(control||data&&draft)&&<section className="wk-panel"><h2>Production messaging</h2>
   {control?<ControlSwitch title={labels.outbound_enabled} checked={control.outbound} change={can(control.outbound?'whatsapp-operations.stop':'whatsapp-operations.resume')&&!busy&&(control.outbound||can('whatsapp-operations.budget'))?on=>saveScoped(on?'whatsapp-operations.resume':'whatsapp-operations.stop',{revision:control.revision},on?'Resume global outbound messaging within approved limits?':'Stop new outbound messages globally?'):undefined}/>:<><p>Turning off the master switch pauses new outbound sends and inbound ingestion. Authenticated inbound events are acknowledged without storing their content and are not replayed. New WhatsApp authentication codes also pause. Existing history, status callbacks and provider media grants are unaffected.</p>{messagingKeys.map(toggle)}{save}</>}
  </section>}
  {current==='limits'&&(control||data&&draft)&&<section className="wk-panel"><h2>Application limits</h2>
   {control?<><ControlSwitch title={labels.daily_limit_enabled} checked={control.dailyEnabled}/><ControlSwitch title={labels.recipient_limit_enabled} checked={control.personalEnabled}/></>:limitKeys.map(toggle)}
   <form onSubmit={e=>{e.preventDefault();if(control&&limitsDirty)saveScoped('whatsapp-operations.limits',{revision:control.revision,...limits},`Enforce ${limits.daily} dispatches per day and ${limits.personal} per recipient? Both limits will be enabled.`);else if(!staff&&dirty)reviewOwner()}}>
    <fieldset disabled={busy||!!staff&&!can('whatsapp-operations.limits')}><LimitFields daily={control?limits.daily:draft!.daily_limit} personal={control?limits.personal:draft!.recipient_daily_limit} max={control} change={(k,n)=>{if(control)setLimits(old=>({...old,[k==='daily_limit'?'daily':'personal']:n}));else change(k,n)}}/>
    {data&&<><p>{data.metrics.dailyUsed} used · {data.control.daily_limit_enabled?`${Math.max(0,data.control.daily_limit-data.metrics.dailyUsed)} remaining`:'No application limit'} · Daily reset {time(data.dayReset)}</p><p>Monthly reset {time(data.monthReset)}. All reservations remain priced. With a limit disabled: usage tracking active; provider restrictions still apply. Provider charges can continue without an application budget ceiling.</p></>}
    {(!staff||can('whatsapp-operations.limits'))&&save}</fieldset></form></section>}
  {staff&&<fieldset disabled={busy}>
   {current==='overview'&&<div className="woc-grid">{control&&<article className="wk-panel"><h2>Live messaging</h2><strong>Outbound switch: {control.outbound?'On':'Off'}</strong><p>Daily limit: {control.dailyEnabled?control.daily:'Off'} · Per recipient: {control.personalEnabled?control.personal:'Off'}</p></article>}{budget&&<article className="wk-panel"><h2>Monthly estimate</h2><strong>{cost(budget.used)}</strong><small>{budget.reservations} reservations</small></article>}</div>}
   {current==='limits'&&budget&&<section className="wk-panel wusage"><h2>Monthly reservation budget</h2><BudgetIndicators data={budget} status={budget.enforced?'Enforced':'No application limit'} enforced={budget.enforced}/>
    {budget.enforced&&(can('whatsapp-operations.increase_budget')||can('whatsapp-operations.reduce_budget'))&&<form className="wwa-operations-form" onSubmit={e=>{e.preventDefault();const cap=parseBudgetInput(allocation,1000000000),key=cap!==null&&cap>budget.cap?'whatsapp-operations.increase_budget':'whatsapp-operations.reduce_budget';if(cap===null||cap===budget.cap||!can(key)){setError('Choose a different allocation within your approved limits.');return}saveScoped(key,{revision:budget.revision,month:budget.month,cap},`${budget.month.slice(0,7)} · Allocation ${cost(budget.cap)} → ${cost(cap)}. This does not cap actual charges.`)}}><Allocation value={allocation} change={setAllocation} disabled={busy}/><button className="wwa-primary">Save budget</button><button type="button" className="wa-secondary" onClick={()=>setAllocation(String(budget.cap/10000))}>Cancel</button></form>}</section>}
   {reports&&['overview','activity'].includes(current)&&<section className="wk-panel"><h2>Dispatch report · 31 IST days</h2>{reports.length?<div className="wa-table-scroll"><table><thead><tr><th>Day</th><th>Status</th><th>Dispatches</th></tr></thead><tbody>{reports.map(r=><tr key={r.dispatch_day+r.status}><td>{r.dispatch_day}</td><td>{r.status}</td><td>{r.n}</td></tr>)}</tbody></table></div>:<p>No dispatches recorded.</p>}</section>}
  </fieldset>}
  {!staff&&<>
  {tab==='templates'&&(data||error)&&<TemplateManagement key={reload} blocked={dirty||busy||!data} changed={readAgain}/>}
   {tab==='campaigns'&&data&&<CampaignOperations key={reload} prerequisites={data.features.template.effective&&data.callbackStatus&&data.control.budget_enabled}/>}
  {data&&draft&&<>
   {tab==='overview'&&<><div className="woc-grid">
    <article className="wk-panel"><h2>Live messaging</h2><strong>{!data.control.master_enabled?'Disabled':Object.values(data.features).some(f=>f.effective)?'Enabled · see channel status':'Restricted'}</strong><p>{data.metrics.pausedToday} authenticated inbound deliveries suppressed today</p></article>
    {(Object.keys(featureNames) as Feature[]).map(f=>{const s=data.features[f],v=observed(f);return <article className="wk-panel" key={f}><h2>{featureNames[f]}</h2><strong className={'woc-state '+(!s.configured?'grey':!s.effective?'red':v?'green':'amber')}>{!s.configured?'Not configured':!s.effective?'Restricted':v?'Operational evidence':'Enabled · unverified'}</strong><small>Last observed: {time(v)}</small>{s.reasons.length>0&&<small>{s.reasons.join(' · ')}</small>}</article>;})}
    <article className="wk-panel"><h2>Twilio</h2><p>Outbound: {data.providerConfigured?'Configured':'Not configured'} · Webhooks: {data.callbackConfigured?'Configured':'Not configured'}. No live probe.</p></article>
    <article className="wk-panel"><h2>Google Shared Drive</h2><p>{!data.driveEnabled?'Disabled by deployment configuration':data.driveConfigured?'Configured · no live probe':'Not configured'}</p></article>
    <article className="wk-panel"><h2>Daily reservations</h2><strong>{data.metrics.dailyUsed} / {data.control.daily_limit_enabled?data.control.daily_limit:'No application limit'}</strong><small>Resets {time(data.dayReset)}</small></article>
    <article className="wk-panel"><h2>Monthly estimate</h2><strong>{cost(data.budget.used)}</strong><small>Remaining: {!data.control.budget_enabled?'No application limit':cost(data.budget.cap===null||data.budget.used===null?null:Math.max(0,data.budget.cap-data.budget.used))}</small><small>{budgetRestriction(data.budget,data.control.budget_enabled,'freeform')}</small></article>
   </div><article className="wk-panel"><h2>Recent dispatch issues</h2>{data.errors.length?data.errors.map((e,i)=><p key={i}>{time(e.at)} · {e.type} · {e.status}</p>):<p>No failed or uncertain dispatches found.</p>}</article></>}
   {tab==='limits'&&<><WhatsAppLiveBudget reloadKey={reload} enforced={data.control.budget_enabled}/><details><summary>Reservation usage dashboard</summary><WhatsAppLiveUsage reloadKey={reload}/></details></>}
   {tab==='templates'&&<section className="wk-panel"><h2>Approved operational templates</h2><p>Stored approval evidence, not a new provider verification. Authentication templates are separate.</p><ul>{data.templates.map(t=><li key={t.purpose}>{t.purpose.replaceAll('_',' ')} · {t.verified&&t.mapped?'Verified':t.mapped?'Mapped, not verified':'Not mapped'} · {time(t.verifiedAt)}</li>)}</ul><a href={whatsappPageHref('whatsapp-live-templates')}>Open Template Manager</a></section>}
   {tab==='attachments'&&<section className="wk-panel"><h2>Shared Drive storage</h2><p>Inbound: {data.features.inboundMedia.effective?'Enabled':data.features.inboundMedia.reasons.join(' · ')}. Outbound: {data.features.outboundMedia.effective?'Enabled':data.features.outboundMedia.reasons.join(' · ')}.</p><p>Encrypted at rest. Inbound: WhatsApp / Attachments / year / month / conversation. Outbound: WhatsApp / Attachments / outbound / year / month / conversation.</p><p>Inbound: JPEG, PNG, WebP, PDF up to 4 MiB. Outbound: JPEG, PNG and PDF up to 4 MiB; static transparent 512×512 WebP stickers under 100 KB.</p><p>Retention: {data.retentionDays} days. History access remains permission-checked; provider links are scoped, temporary and not shown here.</p><p>{data.metrics.uploadIssues} working or failed uploads · {data.metrics.stagingCandidates} staging candidates. Drive trash: {data.trashEnabled?'Enabled by deployment; cleanup blocked here':'Disabled'}. Permanent deletion is unavailable.</p><button className="wa-secondary" disabled={busy||data.trashEnabled} onClick={()=>{if(window.confirm('Clear one eligible staging record? Sent history and Drive trash are not changed.'))void mutate({action:'cleanup_outbound_upload',metadataOnly:true});}}>Clean one eligible staging record</button><p>Drive: {data.driveEnabled&&data.driveConfigured?'Configured; last storage evidence '+time(data.metrics.lastInboundMedia??data.metrics.lastOutboundMedia):'Not available'}</p></section>}
   {tab==='security'&&<><section className="wk-panel"><h2>Production safeguards</h2><ul><li>Active owner session required to change live settings; sign in again within 10 minutes using your normal authentication and MFA policy.</li><li>Twilio signature and Account SID checks required; configuration {data.callbackConfigured?'present':'unavailable'}. Status callback gate: {data.callbackStatus?'enabled':'disabled'}.</li><li>Recipient consent, verified free-form service window, idempotency and unresolved dispatch protection remain enforced.</li><li>Encrypted storage, scoped five-minute provider media grants, {data.retentionDays}-day retention and configuration audit.</li><li>Infrastructure logging: Not verified.</li></ul></section><details><summary>Role permissions</summary><WhatsAppLiveRolePermissions reloadKey={reload}/></details></>}
   {tab==='activity'&&<><section className="wk-panel"><h2>Configuration audit</h2>{auditError?<p role="alert">Audit unavailable.</p>:!audit?<p role="status">Loading audit…</p>:audit.length===0?<p>No changes recorded yet.</p>:<ul className="woc-audit">{audit.map(a=><li key={a.id}><strong>{a.setting.replaceAll('_',' ')}</strong> · {JSON.stringify(a.previous)} → {JSON.stringify(a.value)}<small>{a.actor} · {time(a.at)} · Revision {a.revision} · {a.outcome}</small></li>)}</ul>}</section><WhatsAppLiveDispatchReview reloadKey={reload}/></>}
   {tab==='advanced'&&<><section className="wk-panel"><h2>Diagnostics</h2><p>Live configuration revision: {data.control.revision}. Deployment gates, legacy real-contact release and callback authorization remain independent of EMS preferences.</p><p>Inbound gateway checks the signed envelope before pause handling. This view does not issue provider requests.</p></section><details><summary>Retention diagnostics</summary><WhatsAppLiveRetention reloadKey={reload}/></details><details onToggle={e=>setRehearsal(e.currentTarget.open)}><summary>Legacy preparation and rehearsal</summary>{rehearsal&&<WhatsAppRehearsalControls/>}</details></>}
  </>}
  </>}
 </section>;
}
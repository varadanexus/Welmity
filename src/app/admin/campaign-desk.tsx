'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import './campaign-desk.css';

type Row=Record<string,any>;
type Desk={data:Row;act:(op:string,p:Row,reload?:boolean,after?:(d:any)=>void)=>Promise<void>;filters:Row;filter:(f:Row)=>void;busy:boolean;error:string;notice:string};
const date=(v:any)=>{if(!v)return '—';const t=new Date(/^\d{13}$/.test(String(v))?Number(v):v);return Number.isNaN(t.valueOf())?String(v):t.toLocaleString()};
const words=(v:string)=>v?.replaceAll('_',' ').replace(/^./,a=>a.toUpperCase());
const labels:Record<string,string>={partial:'Partially delivered',syncing:'Synchronizing',accepted:'Submitted',topic_unresolved:'Topic unresolved · not submitted',queued:'Queued',pending_approval:'Pending approval',sent:'Sent',unconfirmed:'No current opt-in'};
function Badge({state}:{state:string}){return <span className="cd-badge" data-state={state}>{labels[state]||words(state)}</span>}
export function Dialog({title,close,children,tools}:{title:string;close:()=>void;children:ReactNode;tools?:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close()},[]);
 return <dialog ref={ref} className="cd-modal" aria-label={title} onCancel={e=>{e.preventDefault();close()}}><header><div><small>WELMITY / CAMPAIGNS</small><h2>{title}</h2></div><div className="om-row">{tools}<button type="button" onClick={close}>Close</button></div></header><div className="cd-scroll">{children}</div></dialog>;
}
function Cards({values}:{values:Row}){return <div className="cd-cards">{Object.entries(values).map(([k,v])=><div key={k}><small>{k}</small><b>{v??'—'}</b></div>)}</div>}
const rate=(v:any,n:any,p?:number)=>p!=null?`${p}%`:v!=null&&n>0?`${(100*v/n).toFixed(1)}%`:'—';
const identity=(x:Row)=>x.audience+x.email;
const compact=({audience,email,version}:Row)=>({audience,email,version});
function download(records:string[][]){
 const csv=[['Name','Email','Audience','Tags','Local status','Added'],...records].map(row=>row.map(value=>`"${String(value).replace(/^([\s]*[=+@-])/g,"'$1").replaceAll('"','""')}"`).join(',')).join('\r\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));a.download='welmity-contacts.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
export function Contacts({data,filters,filter,act,busy,error,suppression,list}:Desk&{suppression:boolean;list:string}){
 const [mode,toggle]=useState(false),[picked,pick]=useState<Row[]>([]),[action,open]=useState(''),[focus,setFocus]=useState<Row>();
 const can=(v:string)=>data.actions.includes(v),items:Row[]=data.contacts.slice(0,50),chosen=new Set(picked.map(identity));
 const active=focus?[focus]:picked,lists:Row[]=data.options||[];
 const options=(kind:string)=>lists.filter(r=>r.kind===kind).map(r=><option value={r.id} key={r.id}>{r.title}</option>);
 function clear(){pick([]);toggle(false);open('');setFocus(undefined)}
 function all(exporting=false){void act('contacts',{method:'select',filters},false,d=>{pick(d.selection);toggle(true);if(exporting)open('export')})}
 const labels:Row={grant:'Record Marketing Consent',withdraw:'Withdraw Consent',add:'Add to Audience',remove:'Remove from Audience',tag:'Assign Tags',untag:'Remove Tags',export:'Export Selected Contacts',new:'Add Contact',edit:'Edit Contact',details:'Contact details'};
 const tools=[...(can('consent')?[...(data.consentTopic?['grant']:[]),'withdraw']:[]),...(can('import')?['add','tag','untag',...(can('lists')&&can('consent')?['remove']:[])]:[]),...(data.canExport?['export']:[])];
 const buttons=tools.map(k=><button type="button" key={k} disabled={!active.length} onClick={()=>open(k)}>{labels[k]}</button>);
 return <article><h2>{suppression?'Unsubscribed & suppressed':'Contact directory'} · {items[0]?.matches??0}</h2>
 <Filters filters={filters} filter={f=>{clear();filter(f)}}><label>Contact<input name="search" defaultValue={filters.search} placeholder="Name or email"/></label>
 {!suppression&&['list','segment'].map(k=><label key={k}>{k==='list'?'Audience':'Segment'}<select name={k} defaultValue={filters[k]}><option value="">All</option>{options(k)}</select></label>)}
 <label>Tag<input name="tag" defaultValue={filters.tag}/></label><label>Consent<select name="consent" defaultValue={filters.consent}><option value="">Any</option><option value="true">Recorded</option><option value="false">Not recorded</option></select></label>
 <label>Subscription<select name="subscription" defaultValue={filters.subscription}><option value="">Any local status</option>{['consented','unconfirmed','withdrawn','suppressed'].map(k=><option key={k} value={k}>{words(k)}</option>)}</select></label></Filters>
 <div className="om-row">{!suppression&&<><button onClick={()=>mode?clear():toggle(true)}>{mode?'Exit selection':'Select'}</button>{can('import')&&<button className="om-primary" onClick={()=>open('new')}>Add Contact</button>}{data.canExport&&<button disabled={!items.length} onClick={()=>all(true)}>Export Contacts</button>}</>}
 {can('suppress')&&<button onClick={()=>{const email=prompt('Existing address to suppress across all audiences');if(email&&confirm('Suppress marketing globally?'))void act('suppress',{email})}}>Suppress address</button>}</div>
 {mode&&<div className="om-row cd-bulk"><b>{picked.length} selected</b><button onClick={()=>pick([...picked,...items.filter(x=>!chosen.has(identity(x))).map(compact)])}>Select page</button><button disabled={!items.length} onClick={()=>all()}>Select all {items[0]?.matches} matching</button><button onClick={()=>pick([])}>Clear selection</button>{buttons}</div>}
 {!items.length?<p>No matching records. {suppression?'No suppressions in this view.':'Clear filters, add a contact or import CSV into an audience.'}</p>:<div className="cd-table"><table><thead><tr>{['Contact','Audience','Tags','Consent','Local status','Topic membership','Added',''].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{items.map(x=><tr key={identity(x)}>
 <td>{mode&&<input type="checkbox" aria-label={`Select ${x.email}`} checked={chosen.has(identity(x))} onChange={e=>pick(e.target.checked?[...picked,compact(x)]:picked.filter(r=>identity(r)!==identity(x)))}/>} <b>{x.name||'Unnamed contact'}</b><div>{x.email}</div></td>
 <td data-label="Audience">{x.title}</td><td data-label="Tags">{x.tag||'—'}</td><td data-label="Consent">{x.withdrawn?'Withdrawn':x.topic_consent?'Topic opt-in':x.consent?'General':'None'}</td><td><Badge state={x.subscription}/>{x.reason&&<div>{words(x.reason)}</div>}</td><td data-label="Topic">{x.observed?`Observed ${date(x.observed)}`:'Not verified'}</td><td data-label="Added">{date(x.added)}</td><td><button onClick={()=>{setFocus(x);open('details')}}>Details</button></td></tr>)}</tbody></table></div>}
 <p>Consent is not proof of Zoho membership. Reports synchronize known opt-outs, hard bounces and complaints. Topic-only withdrawals may not be exposed. Earlier imports may lack dates.</p>
 {action&&<Dialog title={labels[action]} close={()=>{open('');setFocus(undefined)}}>{busy&&<div className="om-progress">Processing…</div>}{error&&<p role="alert">{error}</p>}
 {focus&&<><h3>{focus.name} · {focus.email}</h3><p>{focus.title} · {focus.tag} · {words(focus.subscription)} · Changed {date(focus.changed)}</p>{!suppression&&<p>{focus.evidence}</p>}</>}
 {action==='details'?<div className="om-row">{can('import')&&<button onClick={()=>open('edit')}>Edit Contact</button>}{buttons}
 {focus?.reconcile&&focus.consent&&focus.topic_consent&&!focus.reason&&data.consentTopic&&<button onClick={()=>{if(confirm(`I verified current ${data.consentTopic.name} membership, completed confirmation and no withdrawal in Zoho. Record observation for 24 hours?`))void act('observeTopic',{id:focus.audience,email:focus.email,topic:data.consentTopic.id,consentKey:data.consentKey,confirm:true},true,clear)}}>Record verified Zoho membership</button>}</div>:
 <form key={action} onSubmit={e=>{e.preventDefault();const fields=Object.fromEntries(new FormData(e.currentTarget));
 if(action==='new'){void act('import',{id:fields.target,contacts:[{email:fields.email,name:fields.name,tag:fields.tags}]},true,clear);return}
 void act('contacts',{...fields,method:action,selection:active.map(compact),filters,topic:data.consentTopic?.id,consentKey:data.consentKey,explicit:fields.explicit==='on',confirm:true},action!=='export',d=>{if(d.records)download(d.records);clear()});
 }}>
 {action!=='new'&&<b>{active.length} selected audience records</b>}
 {['add','new'].includes(action)&&<label>Destination audience · no consent transferred<select name="target" required defaultValue={list}><option value="">Choose audience</option>{options('list')}</select></label>}
 {action==='new'&&<label>Email<input name="email" type="email" required/></label>}
 {['new','edit'].includes(action)&&<label>Contact name<input name="name" maxLength={120} defaultValue={focus?.name}/></label>}
 {['new','edit','tag','untag'].includes(action)&&<label>Tags · comma separated<input name="tags" maxLength={60} required={['tag','untag'].includes(action)} defaultValue={action==='edit'?focus?.tag:''}/></label>}
 {action==='grant'&&<><p>Topic: <b>{data.consentTopic?.name}</b>. Existing withdrawals, suppressions and current topic opt-ins are skipped.</p><label>Consent source<input name="source" maxLength={60} required/></label></>}
 {['withdraw','grant'].includes(action)&&<label>Dated {action==='grant'?'consent':'withdrawal'} evidence · no clinical information<input required name="evidence" minLength={5} maxLength={170}/></label>}
 {action==='grant'&&<label><input required name="explicit" type="checkbox"/>I confirm valid, explicit consent for this topic for every selected recipient, with no subsequent withdrawal. Zoho may require confirmation.</label>}
 {action==='remove'&&<p>Clear membership and eligibility in the selected audiences. Retain historical audit records.</p>}
 <button className="om-primary" disabled={busy}>Confirm · {labels[action]}</button></form>}
 </Dialog>}</article>;
}
function metrics(x:Row){const m=x.metrics||{};return {Recipients:x.total,'Handed off':x.submitted_count,Sent:m.emails_sent,Delivered:m.delivered,'Delivery rate':rate(m.delivered,m.emails_sent,m.delivered_percent),Failed:x.failed,Bounced:m.bounces??(m.hardbounce!=null&&m.softbounce!=null?m.hardbounce+m.softbounce:null),Opens:m.opens,'Unique opens':m.unique_opens,'Open rate':rate(m.unique_opens,m.delivered,m.open_percent),'Unique clicks':m.unique_clicks,'Click rate':rate(m.unique_clicks,m.delivered,m.unique_clicked_percent),Unsubscribed:m.unsub,'Provider exclusions':m.excluded,'Provider unsent':m.unsent,'Skipped locally':x.skipped,'Queue pending':x.pending}}
function Filters({filters,filter,children}:{filters:Row;filter:Desk['filter'];children:ReactNode}){
 return <form className="cd-filters" key={JSON.stringify(filters)} onSubmit={e=>{e.preventDefault();filter(Object.fromEntries(new FormData(e.currentTarget)))}}>{children}<button className="om-primary">Apply filters</button><button type="button" onClick={()=>filter({})}>Clear</button></form>;
}
const activity:Record<string,string>={send:'Queued for submission',schedule:'Scheduled',topic_queue:'Topic consent snapshot saved',topic_request:'Requested topic association',topic_result:'Topic response recorded',zoho_topic_response:'Zoho answered the subscription request',topic_excluded:'Recipients excluded before submission',topic_recheck:'Deferred topic verification',topic_filter:'Selected topic enforced by Zoho',zoho_handoff:'Submitted to Zoho',accepted:'Provider accepted submission',zoho_report:'Delivery report synchronized',campaign_content_requested:'Zoho retrieved the email',zoho_audience:'Audience checked',zoho_detail_ok:'Draft checked',sent:'Recipient send confirmed',profile_claim:'Preparing contact personalization',profile_done:'Contact update processed',manual_poll:'Report refresh requested'};
export function CampaignTable({data,filters,filter,act,detail,details,close,edit,busy,error,notice,analytics,timing}:Desk&{detail?:Row;details:(x:Row,op:string,n?:number)=>void;close:()=>void;edit:(x:Row)=>void;analytics:boolean;timing:(x:Row)=>string}){
 const items:Row[]=data.items.slice(0,50),op=analytics?'deliveries':'history';
 const [opening,setOpening]=useState(false);
 useEffect(()=>{if(!busy)setOpening(false)},[busy]);
 const summarize=(key:string)=>{const numbers=items.map(i=>i.metrics?.[key]).filter(v=>typeof v==='number');return numbers.length?numbers.reduce((a,b)=>a+b,0):null};
 const x:Row|undefined=detail&&{...detail.x,...items.find(i=>i.id===detail.x.id),...(detail.report?{metrics:detail.report.metrics,synced:detail.report.stamp}:{})};
 const history:Row[]=detail?.history||[];
 return <><article><h2>{analytics?'Performance':'Campaigns'} · {items[0]?.matches??0} matching</h2><small>Current page · reported totals</small>
 <Cards values={{Campaigns:items.length,Queued:items.filter(i=>i.state==='queued').length,Sent:summarize('emails_sent'),Delivered:summarize('delivered'),'Unique clicks':summarize('unique_clicks')}}/>
 <Filters filters={filters} filter={filter}><label>Search<input name="search" defaultValue={filters.search} placeholder="Campaign, subject, audience"/></label><label>Status<select name="status" defaultValue={filters.status}><option value="">All statuses</option>{'draft scheduled syncing pending_approval approved submitted sent delivered partial failed blocked paused cancelled unknown'.split(' ').map(k=><option value={k} key={k}>{labels[k]||words(k)}</option>)}</select></label>{['from','to'].map(k=><label key={k}>{words(k)} · IST<input type="date" name={k} defaultValue={filters[k]}/></label>)}</Filters>
 {!items.length?<p>No campaigns match this view. Clear filters or start a draft in Create Campaign.</p>:<div className="cd-table"><table><thead><tr>{['Campaign / sender','Audience','Status','Recipients','Sent / delivered','Open / click','Date','Actions'].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{items.map(r=>{const m=metrics(r);return <tr key={r.id}><td data-label="Campaign"><b>{r.campaign_name||r.title}</b><div>{r.address}</div></td><td data-label="Audience">{r.audience||'—'}</td><td data-label="Status"><Badge state={r.status}/>{r.state==='queued'&&<div>{timing(r)}</div>}{r.provider_status?.note&&['failed','blocked'].includes(r.status)&&<p>{r.provider_status.note}</p>}</td><td data-label="Recipients">{r.total}</td><td data-label="Sent / delivered">{m.Sent??'—'} / {m.Delivered??'—'}</td><td data-label="Open / click">{m['Open rate']} / {m['Click rate']}</td><td data-label="Date">{date(r.metrics?.sent_time||r.activity)}</td><td data-label="Actions"><div className="cd-actions">
 {data.actions.includes(op)&&<button onClick={()=>{setOpening(true);details(r,op)}}>{words(op)}</button>}
 {r.state==='draft'&&data.canEdit&&<button onClick={()=>edit(r)}>Edit</button>}
 {['duplicate',...(r.state==='queued'?['pause']:[]),...(['paused','blocked'].includes(r.state)?['resume']:[]),...(['queued','paused','blocked'].includes(r.state)?['cancel']:[])].filter(a=>data.actions.includes(a)).map(a=><button key={a} onClick={()=>{if(confirm(`${words(a)} “${r.title}”? ${a==='duplicate'?'Creates an unsent draft.':a==='resume'?'Processing may start immediately.':''}`))void act(a,{id:r.id,revision:r.revision,confirm:true})}}>{words(a)}</button>)}
 </div></td></tr>})}</tbody></table></div>}
 <p>— means unavailable. Counts reflect provider reports, not proof of delivery to any one address.</p></article>
 {(opening||detail)&&<Dialog title={x?.campaign_name||x?.title||'Campaign history'} close={close} tools={detail&&x&&<button onClick={()=>details(x,op,detail.start)}>Refresh</button>}>
 {busy&&<div className="om-progress">Refreshing…</div>}{error&&<p role="alert">{error}</p>}{notice&&<p>{notice}</p>}
 {detail&&x&&<><Badge state={x.status}/><h3>{x.title}</h3><p>From: {x.display_name} {x.address} · Reply-to: {x.metrics?.reply_to||'Not reported'}</p>
 <p>Created {date(x.created)} · Scheduled {x.authority?.endsWith('.schedule')?date(x.due):'—'} · Submitted {date(x.submitted||x.handed)} · Delivered {date(x.delivered_at)} · Last report {date(x.synced)}</p>
 {detail.providerStatus?.detail.note&&<p className="cd-note">{detail.providerStatus.detail.note}</p>}<Cards values={metrics(x)}/>
 <h3>Recipients</h3>{!detail.jobs.length&&<p>No recipients queued.</p>}{detail.jobs.slice(0,50).map((j:Row)=><div className="om-record" key={j.email}><div><b>{j.name||'Unnamed contact'}</b><div>{j.email}</div></div><Badge state={j.state==='waiting'&&detail.queueState==='blocked'?'blocked':j.state}/>{j.note&&<p>{j.note}</p>}</div>)}
 {detail.start>0&&<button onClick={()=>details(x,op,detail.start-50)}>Previous</button>}{detail.jobs.length>50&&<button onClick={()=>details(x,op,detail.start+50)}>Next</button>}
 <h3>Recent activity</h3><ol className="cd-timeline">{[...history].reverse().filter(e=>e.status||activity[e.kind]).map((e,i)=><li key={i}><small>{date(e.stamp)}</small><div>{activity[e.kind]||words(e.status.state)} {e.status?.note}</div></li>)}</ol>
 <details><summary>Technical audit · latest 60 events</summary>{history.map((e,i)=><p key={i}>{date(e.stamp)} · {e.kind}</p>)}</details></>}
 </Dialog>}</>;
}
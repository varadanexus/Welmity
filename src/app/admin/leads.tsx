'use client';
import {leadDraft,type Values} from './lead-draft';
import ManualLead from './manual-lead';
import Icon from './command-icons';
import {Choice,Zone,countries,zoneLabel} from '../../components/choice';
import {groupPage,leadGroups,origins,type Group} from '../../lib/lead-groups';
import {freshLeadPage} from './lead-cache';
import Link from 'next/link';
import {useEffect,useMemo,useRef,useState} from 'react';
import {transitions,type LiveStage} from '../../lib/amity-live';
import './leads.css';
import {useHandoff} from './lead-handoff';
import {cacheKey,clearLeadSession,getLeadPageState,invalidateLeadCache,queryLeadCache,currentLeadScope,setLeadPageState} from './lead-cache';
import useSafeRefresh from './use-safe-refresh';
type CaseData={case_stage:string;case_owner:string;next_action:string|null;case_due:string|null;case_closed:string|null;review_at:string|null;policy_version:number|null;consent_at:string|null};
type Policy={version:number;effective:string;review_days:number;closed_days:number;applicable:boolean;actor:string;recorded_at:string};
type Settings={history:Policy[];queue:{id:string;stage:string;policy_version:number|null;review_at:string|null;remove_at:string|null}[]};

type Lead=CaseData&{business:Group;whatsapp?:string;manual_details?:Record<string,string>;contact_until?:string;organization?:string;designation?:string;city?:string;expires_at:string|null;reference:string;code:string;name:string;country:string;phone:string|null;email:string|null;category:string;channel:string;page:string|null;status:LiveStage;priority:string;coordinator:string|null;assigned_to:string|null;created_at:string;updated_at:string;due:string|null;case_id:string|null;proposal_at:string|null;archived_at:string|null;revision:number};
type Directory={manualReady:boolean;rows:Lead[];metrics:Record<string,number>;total:number;owners:{id:string;display_name:string}[];terms?:Pick<Policy,'version'|'review_days'|'closed_days'>};
const columns=['lead','contact','country','enquiry','channel','assignee','status','priority','activity','followup'];
function savedColumns(key:string){
 try{
  const saved:unknown=JSON.parse(localStorage.getItem(key)??'null');
   if(Array.isArray(saved)&&saved.includes('lead'))return columns.filter(c=>saved.includes(c));
 }catch{/* Storage may be disabled. */}
 return columns;
}
type WorkspaceData={groups?:{business:Group;count:number}[];expires_at?:string;events?:string[];canExport?:boolean;metrics?:Record<string,number>;pipeline?:{status:string;count:number}[];sources?:{channel:string;count:number}[];countries?:{country:string;count:number}[];recent?:Lead[];workload?:{id:string;display_name:string;active:number;overdue:number}[];queue?:Lead[];funnel?:{status:string;count:number}[];followups?:Record<string,number>;employees?:{display_name:string;assigned:number;qualified:number;closed:number}[];rows?:Record<string,unknown>[];total?:number;page?:number;limit?:number;actors?:{id:string;display_name:string}[]};
type Detail={owners:Directory['owners'];terms:Directory['terms'];lead:Lead&{handoff:boolean;editable:boolean;fields:{key:string;label:string;value:string;max:number;choices?:Record<string,string>}[];consent_version:string;language:string;method:string;relationship:string;expires_at:string;operational_details?:Record<string,string>;website_details:Record<string,unknown>|null};activity:{action:string;created_at:string;display_name:string;detail:string}[];assignments:{created_at:string;display_name:string;previous_name:string|null;new_name:string|null;reason:string}[];caseAssignments:{created_at:string;display_name:string;previous_name:string|null;new_name:string|null;reason:string}[]};
const date=(v:string|null)=>v?new Date(v).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'long'}):'—';
const stage=(r:Lead)=>r.archived_at?'Archived':r.case_id?'Converted':r.status==='closed'?'Closed':r.proposal_at&&r.status==='qualified'?'Proposal sent':r.status==='new'&&r.assigned_to?'Assigned':r.status;
const readableEvent=(action:string)=>({assign:'Coordinator assigned',status:'Status changed',priority:'Priority changed',schedule:'Follow-up scheduled',complete:'Follow-up completed',note:'Internal note added',proposal:'Proposal recorded',convert:'Patient case created',archive:'Lead archived',restore:'Lead restored',case:'Patient case updated',call:'Call outcome recorded',handoff:'Communication workspace opened',lead_view:'Lead viewed',lead_updated:'Lead updated',lead_bulk_assign:'Coordinators assigned',case_policy_published:'Retention policy published'}[action]??action.replaceAll('_',' ').replace(/^\w/,c=>c.toUpperCase()));
function PolicyEditor({settings,busy,run,reload}:{settings:Settings;busy:boolean;run:(fn:()=>Promise<void>)=>Promise<void>;reload:()=>void}){
 const [draft,setDraft]=useState({review:'',closed:'',effective:''}),[showChanges,setShowChanges]=useState(false),[saving,setSaving]=useState(false);
 const current=settings.history[0],previous=current?.version??0;
 const review=Number(draft.review),closed=Number(draft.closed);
 const valid=Number.isInteger(review)&&review>=1&&review<=365&&Number.isInteger(closed)&&closed>=1&&closed<=3650&&/^20\d\d-\d\d-\d\d$/.test(draft.effective)&&draft.effective>=new Date().toISOString().slice(0,10)&&(!current||draft.effective>current.effective);
 function preview(e:React.FormEvent<HTMLFormElement>){e.preventDefault();setShowChanges(true)}
 async function save(){if(!valid||saving)return;if(!window.confirm(`Save immutable v${previous+1} effective ${draft.effective} UTC? This changes only future case terms; existing terms remain unchanged.`))return;setSaving(true);try{await run(async()=>{await leadApi({op:'publish-policy',previous,review,closed,effective:draft.effective,confirm:true});reload();setShowChanges(false);setDraft({review:'',closed:'',effective:''})})}finally{setSaving(false)}}
 return <section className="retention-editor" aria-label="Retention policy editor"><div className="retention-editor-head"><div><h2>Policy configuration</h2><p>Preview calculates locally. It never calls a mutation endpoint or creates a policy version.</p></div><span className="retention-state">Active {current?`v${current.version}`:'not configured'}</span></div><form className="lead-controls" onSubmit={preview}><label>Review interval (days)<input name="review" type="number" required min={1} max={365} value={draft.review} onChange={e=>setDraft(x=>({...x,review:e.target.value}))}/></label><label>Days after closure<input name="closed" type="number" required min={1} max={3650} value={draft.closed} onChange={e=>setDraft(x=>({...x,closed:e.target.value}))}/></label><label>Effective UTC<input name="effective" type="date" required min={new Date().toISOString().slice(0,10)} value={draft.effective} onChange={e=>setDraft(x=>({...x,effective:e.target.value}))}/></label><button type="submit" disabled={busy}>Preview changes</button></form>{showChanges&&<div className="retention-diff" role="status"><h3>Proposed v{previous+1}</h3><p>Effective {draft.effective||'—'} UTC · Review every {draft.review||'—'} days · Remove {draft.closed||'—'} days after completion or cancellation.</p>{!valid&&<p className="wa-error">Complete valid values and choose an effective date later than the current policy.</p>}<div className="lead-controls"><button type="button" disabled={!valid||busy||saving} onClick={()=>void save()}>{saving||busy?'Saving…':'Save policy'}</button><button type="button" disabled={saving||busy} onClick={()=>setShowChanges(false)}>Cancel</button></div></div>}</section>;
}
async function leadApi<T>(body:object,signal?:AbortSignal):Promise<T>{
 const leadScope=currentLeadScope();if(!leadScope)throw Error('Sign in again.');
 const response=await fetch('/api/welmity-admin',{signal,method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'leads',leadScope,...body})});
 if(response.status===401||response.status===403){clearLeadSession();window.location.replace('/admin');throw Error('Access changed.');}
 const data=await response.json();if(leadScope!==currentLeadScope())throw Error('Session changed.');if(!response.ok)throw Error(data.error||'Request unavailable.');return data;
}
type LeadProps={owner?:boolean;permissions?:string[];cases?:boolean;page?:string;userId:string};
type CasePerson={id:string;display_name:string};
type CaseBinding=(key:string)=>{value:string;onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLSelectElement>)=>void};
export function CaseDetail({stage,next,due,owner,owners,bind,review,children,commit,busy=false,stageAccess=true,closeAccess=true}:{stage:string;next:string|null;due:string|null;owner:string;owners?:CasePerson[];bind?:CaseBinding;review?:React.ReactNode;children?:React.ReactNode;commit?:(kind:'transition'|'reassign')=>void;busy?:boolean;stageAccess?:boolean;closeAccess?:boolean}){
 const target=bind?.('caseStage').value,changed=bind?.('caseOwner').value!==owner;
 const closing=target==='completed'||target==='cancelled';
 const stages=stage==='planning'?['planning','coordination','cancelled']:['coordination','follow_up','completed','cancelled'];
 return <section className="wa-panel"><h3>Patient case · <span className="lead-status-pill">{stage.replaceAll('_',' ')}</span></h3>
  <p>{next} · {date(due)}</p>{owners&&<p>Case coordinator: {owners.find(o=>o.id===owner)?.display_name??'Unavailable'}</p>}{children}{review}
  {bind&&<fieldset className="lead-controls" disabled={busy}>
   {owners&&<><label>Case coordinator<select disabled={!owners.length} {...bind('caseOwner')}>{!owners.some(o=>o.id===owner)&&<option value={owner}>Current coordinator</option>}{owners.map(o=><option key={o.id} value={o.id}>{o.display_name}</option>)}</select></label>
    {(changed||bind('caseReason').value)&&<label>Reason<input maxLength={500} {...bind('caseReason')}/></label>}
    {commit&&<button type="button" disabled={!changed||!bind('caseReason').value.trim()||target!==stage} onClick={()=>commit('reassign')}>Reassign case</button>}</>}
   {(stageAccess||closeAccess)&&<><label>Case stage<select {...bind('caseStage')}>{stages.filter(x=>x===stage||(['completed','cancelled'].includes(x)?closeAccess:stageAccess)).map(x=><option key={x} value={x}>{x.replaceAll('_',' ')}</option>)}</select></label>
   <label>Next action · no clinical details<input disabled={closing} maxLength={300} {...bind('caseNext')}/></label>
   <label>Due locally{target==='follow_up'?' (required)':''}<input disabled={closing} type="datetime-local" {...bind('caseDue')}/></label>
   {commit&&<><small>Save reassignment and stage changes separately. Closing a case is final.</small><button type="button" disabled={changed||target===stage||!closing&&!bind('caseNext').value.trim()||target==='follow_up'&&!bind('caseDue').value} onClick={()=>commit('transition')}>Update stage</button></>}</>}
  </fieldset>}
 </section>;
}
type CaseRow={id:string;title:string;stage:string;due:string|null;coordinator?:string;next?:string|null;details?:React.ReactNode};
export function CaseTable({rows,total,offset,go,open}:{rows:CaseRow[];total:number;offset:number;go:(n:number)=>void;open:(id:string)=>void}){
 const coordinator=rows.some(r=>r.coordinator!==undefined);
 return <><div className="wa-table-scroll" tabIndex={0} role="region" aria-label="Patient coordination cases"><table><thead><tr><th>Case</th>{coordinator&&<th>Coordinator</th>}<th>Status</th><th>Next action</th><th>Follow-up</th></tr></thead><tbody>
 {rows.map(r=><tr key={r.id} className="lead-row" tabIndex={0} onClick={()=>open(r.id)} onKeyDown={e=>{if(e.target===e.currentTarget&&['Enter',' '].includes(e.key)){e.preventDefault();open(r.id)}}}><td><strong>{r.title}</strong>{r.details}</td>{coordinator&&<td>{r.coordinator||'—'}</td>}<td><span className="lead-status-pill">{r.stage.replaceAll('_',' ')}</span></td><td>{r.next||'—'}</td><td>{date(r.due)}</td></tr>)}
 </tbody></table></div>{!rows.length&&<p>No matching cases on this page.</p>}<div className="lead-controls"><button disabled={!offset} onClick={()=>go(offset-25)}>Previous</button> Page {offset/25+1} · {total} results <button disabled={offset+25>=total} onClick={()=>go(offset+25)}>Next</button></div></>;
}
function CaseHeading({qa=false}:{qa?:boolean}){return <><nav className="lead-breadcrumb" aria-label="Breadcrumb"><Link href="/admin">Command Centre</Link><span>/</span>Patient Operations</nav><header className="lead-workspace-header"><div><p className="lead-kicker">LEAD OPERATIONS</p><h1>{qa?'Synthetic coordination cases':'Patient coordination cases'}</h1><p>Patient coordination cases and authorised follow-up.</p></div></header></>}
export default function Leads({scopedCases,qa,...props}:LeadProps&{scopedCases?:React.ReactNode;qa?:boolean}){
 if(props.cases&&!props.owner)return <main className="wc-home lead-desk"><CaseHeading qa={qa}/>{scopedCases}</main>;
 return <LeadRecords {...props}/>;
}
function LeadRecords({cases=false,page='leads-overview',userId,owner=false,permissions=[]}:LeadProps){
 function api<T>(body:object,signal?:AbortSignal){return leadApi<T>({...body,workspacePage:page},signal)}
 const {transfer}=useHandoff();
 const group=groupPage(page),allowed=(key:string)=>owner||permissions.includes('leads.'+key);
 const tablePage=!cases&&(!!group||['leads-all','leads-new','leads-mine','leads-closed'].includes(page));
 const [selecting,selectMode]=useState(false),[creating,createMode]=useState(false),[notice,notify]=useState(''),[bulk,assignBulk]=useState('');
 const [contacts,contactMode]=useState(false),contactDialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(contacts)contactDialog.current?.showModal()},[contacts]);

 const modalScope=useRef('');
 const [shell,showShell]=useState<Lead>(),[pendingFields,change]=useState<Values>({}),[saved,message]=useState('');
 const [ready,loaded]=useState<string[]>([]),[retry,again]=useState(0);
 const lastRevision=useRef<number|null>(null),confirmDialog=useRef<HTMLDialogElement>(null),exit=useRef<(()=>void)|null>(null),generation=useRef(0),saving=useRef(false);
 const [warning,warn]=useState(false);
 const preferenceKey='welmity:leads:columns:v1:'+userId+':'+page;

 function consent(op:'convert'|'adopt',coordinator?:string){
  if(policy&&confirm(`Verify identity and separate patient or authorised representative agreement to non-clinical coordination under v${policy.version}. Have you explained review every ${policy.review_days} days and removal eligibility ${policy.closed_days} days after completion or cancellation, and obtained agreement? This records your attestation.`))save(op,'verified-patient',{version:policy.version,consent:true,confirm:true,coordinator});
 }
  const initialView=cases?'converted':page==='leads-new'?'incoming':page==='leads-mine'?'mine':page==='leads-followups'?'followups':page==='leads-closed'?'inactive':'all';
  const directoryPage=!!group||cases||['leads-all','leads-new','leads-mine','leads-followups','leads-pipeline','leads-closed'].includes(page);
  const savedPage=getLeadPageState(userId,page,page==='leads-activity'?{}:{view:initialView,sort:'recent',...(group?{business:group}:{})});
  const [filters,setFilters]=useState<Record<string,string>>(savedPage.filters),[offset,setOffset]=useState(savedPage.offset),[reload,setReload]=useState(0);
  const [activityFilters,setActivityFilters]=useState({...{search:'',event:'',actor:'',from:'',to:'',page:'0'},...(page==='leads-activity'?savedPage.filters:{})});
  const directoryKey=cacheKey(userId,'directory',JSON.stringify({cases,page,filters,offset}));
  const workspaceKey=cacheKey(userId,'workspace',JSON.stringify({page,activityFilters:page==='leads-activity'?activityFilters:undefined}));
  const auditPage=page==='leads-activity';
  const queryKey=directoryPage?directoryKey:workspaceKey;
  const cached=freshLeadPage<Directory|Settings|WorkspaceData>(queryKey,owner);
  const [settings,setSettings]=useState<Settings|undefined>(()=>page==='leads-retention'?cached as Settings:undefined);
  const [list,setList]=useState<Directory|undefined>(()=>directoryPage?cached as Directory:undefined),[detail,setDetail]=useState<Detail>(),[workspaceData,setWorkspaceData]=useState<WorkspaceData|undefined>(()=>!directoryPage&&page!=='leads-retention'?cached as WorkspaceData:undefined),[busy,setBusy]=useState(false),[error,setError]=useState('');

  const [draft,setDraft]=useState(activityFilters);
  const [selectedEvent,setSelectedEvent]=useState('');
  const activitySelected=workspaceData?.rows?.find(x=>String(x.kind)+':'+String(x.id)===selectedEvent);
  const detailDialog=useRef<HTMLDialogElement>(null),detailTrigger=useRef<HTMLElement|null>(null);
  const [selected,setSelected]=useState<string[]>([]),[visibleColumns,setVisibleColumns]=useState(columns),[columnMenu,setColumnMenu]=useState(false),[advancedOpen,setAdvancedOpen]=useState(false),[editOpen,setEditOpen]=useState(false),[modalTab,setModalTab]=useState('overview');
 const owners=ready.includes('workflow')?detail?.owners??[]:list?.owners??[];
 const policy=detail?.terms??settings?.history.find(v=>v.applicable)??list?.terms;
  const currentPolicy=settings?.history.find(v=>v.applicable);
 useEffect(()=>setVisibleColumns(savedColumns(preferenceKey)),[preferenceKey]);
 function toggleColumn(column:string){
   const next =columns.filter(c=>c==='lead'||(c===column?!visibleColumns.includes(c):visibleColumns.includes(c)));
  setVisibleColumns(next);
  try{localStorage.setItem(preferenceKey,JSON.stringify(next))}catch{setError('Column preferences could not be saved in this browser.')}
 }
 const selectedPage=useMemo(()=>list?.rows.map(x=>x.reference).filter(x=>selected.includes(x))??[],[list,selected]);
  useEffect(()=>{setLeadPageState(userId,page,{filters:auditPage?activityFilters:filters,offset})},[userId,page,filters,offset,activityFilters,auditPage]);
  async function run(fn:()=>Promise<void>){if(busy)return;setBusy(true);setError('');try{await fn()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  async function refresh(apply:()=>boolean,force=false){
   const ops:Record<string,string>={'leads-overview':'overview','leads-assignments':'assignments','leads-reports':'reports','leads-activity':'activity','leads-retention':'policy'};
   const op=directoryPage?'list':ops[page];if(!op)return;
   const body=directoryPage?{op,filters,offset}:auditPage?{op,filters:activityFilters}:{op};
   const data=(!force&&freshLeadPage<Directory|Settings|WorkspaceData>(queryKey,owner,15000))||await queryLeadCache<Directory|Settings|WorkspaceData>(queryKey,(signal,tag)=>api({...body,tag},signal));
   if(!apply())return;
   if(directoryPage)setList(data as Directory);else if(op==='policy')setSettings(data as Settings);else setWorkspaceData(data as WorkspaceData);
  }
  useEffect(()=>{
   let alive=true;setError('');setSelectedEvent('');setSelected([]);if(!reload){setList(directoryPage?cached as Directory:undefined);setWorkspaceData(!directoryPage&&page!=='leads-retention'?cached as WorkspaceData:undefined);setSettings(page==='leads-retention'?cached as Settings:undefined)}
   void refresh(()=>alive,reload>0).catch(e=>{if(alive&&e.name!=='AbortError')setError(e.message)});
   return()=>{alive=false};
  },[queryKey,reload]);
  useSafeRefresh(async mayApply=>refresh(mayApply,true),!busy&&!shell&&!detail&&!editOpen&&!creating,queryKey,35000);
  const r=detail?.lead,head=r??shell;
  const plan=r?leadDraft(r,pendingFields,owners):null,dirty=!!plan?.rows.length;
  const value=(key:string)=>plan?.value(key)??'';
  function put(key:string,v:string){if(!saving.current){change(old=>({...old,[key]:v}));message('')}}
  function bind(key:string){return {value:value(key),onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>)=>put(key,e.target.value)}}
  function reset(){change({});setError('');message('');setEditOpen(false)}
  function dismiss(){generation.current++;reset();exit.current=null;warn(false);contactMode(false);showShell(undefined);setDetail(undefined);loaded([]);requestAnimationFrame(()=>detailTrigger.current?.focus())}
  function finish(){const next=exit.current;dismiss();if(next)setTimeout(next,0)}
  function leave(next?:()=>void){if(saving.current||busy&&!!r)return;if(!dirty){dismiss();next?.();return}exit.current=next??null;warn(true)}
  const closeDetail=()=>leave();
  function tab(next:string){if(saving.current)return;setEditOpen(false);setModalTab(next);detailDialog.current?.querySelector('.lead-body')?.scrollTo(0,0)}
  function fetchPart(id:string,section:string){
   return queryLeadCache<Detail>(cacheKey(userId,'detail',id+':'+section),async signal=>{
    const data=await api<Detail>({op:'detail',id,section},signal);
    return {data,tag:String(data.lead.revision)};
   });
  }
  async function open(id:string){
   const token=++generation.current;
   detailTrigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
   const row=[...(list?.rows??[]),...(workspaceData?.recent??[]),...(workspaceData?.queue??[])].find(x=>x.reference===id);
   if(row&&[row.expires_at,row.contact_until].some(v=>v&&Date.parse(v)<=Date.now()))throw Error('Lead expired.');
   modalScope.current=currentLeadScope();lastRevision.current=null;reset();setModalTab('overview');loaded([]);setDetail(undefined);showShell(row);
   try{
    const fresh=await fetchPart(id,'overview');
    if(token!==generation.current)return;
    setDetail(fresh);showShell(fresh.lead);
   }catch(e){if(token===generation.current){dismiss();throw e}}
  }
  const section=editOpen||['enquiry','communication'].includes(modalTab)?'fields':['case','workflow'].includes(modalTab)?'workflow':['activity','notes','followups'].includes(modalTab)?'history':'';
  const needsPart=!!section&&!ready.includes(section);
  const waiting=needsPart&&!(section==='history'&&ready.includes('refresh-history'));
  useEffect(()=>{
   if(!r||!needsPart)return;
   const token=generation.current,id=r.reference,revision=r.revision;
   function accept(data:Detail){
    if(token!==generation.current||modalScope.current!==currentLeadScope())return;
    if(data.lead.revision!==revision)throw Error('Lead changed. Reopen to review the latest version.');
    setDetail(old=>old&&({...old,lead:data.lead,...(section==='history'?{activity:data.activity,assignments:data.assignments,caseAssignments:data.caseAssignments}:{}),...(section==='workflow'?{owners:data.owners,terms:data.terms}:{})}));
    loaded(parts=>Array.from(new Set([...parts,section,'fields'])));
   }
   // The audited overview has already rechecked this revision and scope.
   const cachedPart=freshLeadPage<Detail>(cacheKey(userId,'detail',id+':'+section),owner,15000);
   if(cachedPart?.lead.revision===revision&&cachedPart.lead.case_owner===r.case_owner&&cachedPart.lead.editable===r.editable)accept(cachedPart);
   void fetchPart(id,section).then(accept).catch(e=>{if(token!==generation.current||e.name==='AbortError')return;setError(e.message)});
  },[r?.reference,r?.revision,section,needsPart,retry]);
  useEffect(()=>{if(warning)confirmDialog.current?.showModal()},[warning]);
  useEffect(()=>{if(!saved)return;const timer=setTimeout(()=>message(''),3500);return()=>clearTimeout(timer)},[saved]);
  useEffect(()=>{
   if(!dirty)return;
   const unload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
   const link=(e:MouseEvent)=>{const a=(e.target as Element)?.closest?.('a');if(!a||a.target==='_blank'||!a.href||e.ctrlKey||e.metaKey)return;e.preventDefault();e.stopImmediatePropagation();leave(()=>location.assign(a.href))};
   const nav=(e:Event)=>{const event=e as Event&{navigationType:string;destination:{url:string;index:number}};if(!e.cancelable||event.navigationType!=='traverse')return;e.preventDefault();const dest=event.destination;const index=(window as Window&{navigation?:{currentEntry:{index:number}}}).navigation?.currentEntry.index;leave(()=>setTimeout(()=>index===undefined?location.assign(dest.url):history.go(dest.index-index),0))};
   const navigation=(window as Window&{navigation?:EventTarget}).navigation;
   navigation?.addEventListener('navigate',nav);window.addEventListener('beforeunload',unload);document.addEventListener('click',link,true);
   return()=>{navigation?.removeEventListener('navigate',nav);window.removeEventListener('beforeunload',unload);document.removeEventListener('click',link,true)};
  },[dirty,busy]);
  useEffect(()=>{
   const times=[...(list?.rows??[]),...(workspaceData?.recent??[]),...(workspaceData?.queue??[]),detail?.lead].flatMap(x=>[x?.expires_at,x?.contact_until]).concat(workspaceData?.expires_at,settings?.queue.map(x=>x.remove_at)??[]).filter(Boolean).map(x=>Date.parse(String(x)));
   if(!times.length)return;
   const expire=()=>{dismiss();invalidateLeadCache(userId);setList(undefined);setWorkspaceData(undefined);setSettings(undefined);setDetail(undefined);setEditOpen(false);setReload(n=>n+1)};
   const timer=setTimeout(expire,Math.min(2147483647,Math.max(0,Math.min(...times)-Date.now())));
   return()=>clearTimeout(timer);
  },[list,workspaceData,settings,detail,userId]);
  useEffect(()=>{if(!head)return;const dialog=detailDialog.current;if(dialog&&!dialog.open)dialog.showModal();requestAnimationFrame(()=>dialog?.querySelector<HTMLElement>('[data-lead-close]')?.focus());return()=>{if(dialog?.open)dialog.close()}},[head?.reference]);
 function apply(fresh:Detail){
  generation.current++;invalidateLeadCache(userId,fresh.lead.reference);
  setDetail(old=>({...fresh,owners:old?.owners??[],terms:old?.terms,activity:old?.activity??[],assignments:old?.assignments??[],caseAssignments:old?.caseAssignments??[]}));showShell(fresh.lead);
  loaded(parts=>Array.from(new Set([...parts.filter(k=>k!=='history'),'fields',...(parts.includes('history')?['refresh-history']:[])])));
  change({});setSelected([]);setReload(n=>n+1);message('Changes saved');
 }
 function persist(close=false){
  if(!r||!dirty||!plan||saving.current||busy)return;
  if(modalScope.current!==currentLeadScope()){dismiss();return}
  if(value('status')==='closed'&&r.status!=='closed'&&!confirm('Close lead and cancel follow-up?'))return;
  if(value('assigned')!==(r.assigned_to??'')&&!confirm('Confirm coordinator change?'))return;
  if(['completed','cancelled'].includes(value('caseStage'))&&value('caseStage')!==r.case_stage&&!confirm('Close this coordination case?'))return;
  const token=generation.current,body=detailDialog.current?.querySelector('.lead-body'),top=body?.scrollTop??0;
  saving.current=true;
  void run(async()=>{
   try{
    const data=await api<Detail|{transferred:true}>({op:'save-changes',id:r.reference,revision:r.revision,changes:plan.payload()});
    invalidateLeadCache(userId,r.reference);if(token!==generation.current)return;
    if('transferred' in data){setList(undefined);setWorkspaceData(undefined);setReload(n=>n+1);dismiss();return}
    lastRevision.current=data.lead.revision;apply(data);if(close)finish();else requestAnimationFrame(()=>body?.scrollTo(0,top));
   }catch(e){warn(false);throw e}finally{saving.current=false}
  });
 }
 function save(op:string,value='',extra:Record<string,unknown>={}){
  if(!r||busy||saving.current)return;
  if(dirty){setError('Save or reset pending changes before this action.');return}
  const token=generation.current;saving.current=true;
  void run(async()=>{try{
   await api({...extra,op,id:r.reference,revision:r.revision,value});invalidateLeadCache(userId,r.reference);
   if(token!==generation.current)return;
   try{const data=await fetchPart(r.reference,'saved');if(token===generation.current)apply(data)}catch{dismiss();setReload(n=>n+1);throw Error('Saved. Reopen the authorized record to review changes.')}
  }finally{saving.current=false}});
 }
 async function download(){
  const {csv}=await api<{csv:string}>({op:'export',filters,offset:0});
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='lead-workflow.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }
  async function moveLead(lead:Lead,next:LiveStage){
   if(!allowed('update')||!transitions[lead.status].includes(next)||next==='closed'&&!confirm('Close this lead and clear its follow-up?'))return;
   await run(async()=>{await api({op:'status',id:lead.reference,revision:lead.revision,value:next});invalidateLeadCache(userId,lead.reference);setReload(n=>n+1)});
  }
  async function bulkAssign(){const assignee=bulk;if(!confirm('Change assignment for '+selectedPage.length+' selected leads?'))return;const reason=prompt('Reason for this bulk assignment');if(!reason?.trim())return;await run(async()=>{await api({op:'bulk-assign',ids:selectedPage,assignee:assignee.trim(),reason:reason.trim()});invalidateLeadCache(userId);setSelected([]);selectMode(false);setReload(n=>n+1)})}
  useEffect(()=>{const main=document.querySelector<HTMLElement>('.wc-main');if(!main)return;
   const remember=()=>setLeadPageState(userId,page,{scrollTop:main.scrollTop});main.addEventListener('scroll',remember,{passive:true});return()=>main.removeEventListener('scroll',remember)
  },[userId,page]);
  useEffect(()=>{const main=document.querySelector<HTMLElement>('.wc-main'),state=getLeadPageState(userId,page,page==='leads-activity'?{}:{view:initialView,sort:'recent',...(group?{business:group}:{})});if(main){const frame=requestAnimationFrame(()=>{main.scrollTop=state.scrollTop});return()=>cancelAnimationFrame(frame)}},[userId,page,initialView,!!list,!!workspaceData,!!settings]);

  function activate(id:string){if(selecting)setSelected(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]);else void run(()=>open(id))}
  return <main className="wc-home lead-desk">
  {creating&&<ManualLead initial={group} ready={!!list?.manualReady} owners={owners} busy={busy} error={error} close={()=>{createMode(false);setError('')}} create={(fields,token)=>void run(async()=>{
   const {reference}=await api<{reference:string}>({op:'create',fields,token});invalidateLeadCache(userId,reference);createMode(false);notify('Lead created');setReload(n=>n+1);await open(reference)
  })}/>}
  {notice&&<p role="status">{notice}</p>}
  {!directoryPage&&page!=='leads-settings'&&!settings&&!workspaceData&&!error&&<p className="lead-skeleton" role="status">Loading authorized workspace…</p>}
  {cases&&!r?<CaseHeading/>:<><nav className="lead-breadcrumb" aria-label="Breadcrumb"><Link href="/admin">Command Centre</Link><span>/</span>{cases?'Patient Operations':'Leads'}{r&&<><span>/</span>{r.code}</>}</nav>
  <header className="lead-workspace-header"><div><p className="lead-kicker">LEAD OPERATIONS</p><h1>{cases?'Patient coordination cases':page==='leads-overview'?'Overview':page==='leads-new'?'New & Unassigned':page==='leads-mine'?'My Leads':page==='leads-followups'?'Follow-ups':page==='leads-pipeline'?'Pipeline':page==='leads-closed'?'Closed & Archived':page==='leads-assignments'?'Assignments':page==='leads-reports'?'Reports':page==='leads-retention'?'Retention Policy':page==='leads-activity'?'Activity & Audit':page==='leads-settings'?'Settings':group?leadGroups[group]:'All Leads'}</h1><p>{cases?'Patient coordination cases and authorised follow-up.':page==='leads-retention'?'Published case retention terms and scheduled actions.':'Operational lead workflow and ownership.'}</p></div>{directoryPage&&!cases&&<div className="lead-header-meta"><span>{list?.total??'—'} visible leads</span>{(owner&&(group||page==='leads-all')||!owner&&list?.manualReady)&&<button className="lead-primary" onClick={()=>{setError('');createMode(true)}}><Icon name="lead-plus"/> Add Lead</button>}<button type="button" onClick={()=>setReload(n=>n+1)} disabled={busy}>Refresh</button></div>}</header>
  </>}
  {settings&&page==='leads-retention'&&<section className="lead-retention-page"><section className="wa-panel"><div className="retention-current-head"><div><span className="lead-kicker">CURRENT POLICY</span><h2>{currentPolicy?`Version ${currentPolicy.version}`:'No effective policy'}</h2></div><span className="retention-state">{currentPolicy?'Effective':'Not configured'}</span></div>{currentPolicy?<div className="retention-current-grid"><div><span>Review interval</span><strong>{currentPolicy.review_days} days</strong></div><div><span>Closed-case retention</span><strong>{currentPolicy.closed_days} days</strong></div><div><span>Effective date</span><strong>{currentPolicy.effective} UTC</strong></div></div>:<p>No policy is currently effective. Conversion remains protected until an approved policy exists.</p>}</section><PolicyEditor settings={settings} busy={busy} run={run} reload={()=>{invalidateLeadCache(userId);setReload(n=>n+1)}}/><section className="wa-panel"><h2>Policy history</h2><div className="wa-table-scroll"><table><thead><tr><th>Version</th><th>Review interval</th><th>Closed-case retention</th><th>Effective date</th><th>Created</th><th>Created by</th><th>Status</th></tr></thead><tbody>{settings.history.map(v=><tr key={v.version}><td>v{v.version}</td><td>{v.review_days} days</td><td>{v.closed_days} days</td><td>{v.effective} UTC</td><td>{date(v.recorded_at)}</td><td>{v.actor}</td><td><span className="lead-status-pill">{v.applicable?'Effective':v.effective>new Date().toISOString().slice(0,10)?'Scheduled':'Historical'}</span></td></tr>)}</tbody></table></div></section><section className="wa-panel"><h2>Upcoming retention actions</h2><div className="wa-table-scroll"><table><thead><tr><th>Case reference</th><th>Case status</th><th>Scheduled action</th><th>Scheduled date</th></tr></thead><tbody>{settings.queue.map(c=><tr key={c.id}><td>{c.id.slice(0,8).toUpperCase()}</td><td>{c.stage}</td><td>{!c.policy_version?'Individual review':c.remove_at?'Removal':'Review'}</td><td>{date(c.remove_at??c.review_at)}</td></tr>)}</tbody></table></div></section></section>}
  {error&&<p className="wa-error" role="alert">{error} <button onClick={()=>setReload(n=>n+1)}>Retry</button></p>}
  {workspaceData?.groups&&<div className="lead-compact-counts">{Object.entries(leadGroups).map(([k,label])=><span key={k}><b>{workspaceData.groups?.find(g=>g.business===k)?.count??0}</b>{label}</span>)}</div>}
  {busy&&<p role="status">Working…</p>}
  {page==='leads-overview'&&workspaceData&& <section className="lead-special"><div className="lead-grid">{Object.entries(workspaceData.metrics??{}).map(([k,v])=><article key={k} className="wa-panel"><span>{k.replaceAll('_',' ')}</span><strong>{v}</strong></article>)}</div><div className="lead-columns"><section className="wa-panel"><h2>Pipeline</h2>{workspaceData.pipeline?.map(x=><p key={x.status}><b>{x.status}</b> <span>{x.count}</span></p>)}</section><section className="wa-panel"><h2>Sources</h2>{workspaceData.sources?.map(x=><p key={x.channel}>{x.channel} · {x.count}</p>)}</section><section className="wa-panel"><h2>Countries</h2>{workspaceData.countries?.map(x=><p key={x.country}>{x.country} · {x.count}</p>)}</section></div><section className="wa-panel"><h2>Recent enquiries</h2>{!workspaceData.recent?.length&&<p>No recent enquiries.</p>}{workspaceData.recent?.map(x=><p key={x.reference}><button onClick={()=>void run(()=>open(x.reference))}>{x.code}</button> · {x.name} · {stage(x)}</p>)}</section></section>}
  {page==='leads-assignments'&&workspaceData&&<section className="lead-special"><section className="wa-panel"><h2>Authorised workload</h2><div className="wa-table-scroll"><table><thead><tr><th>Employee</th><th>Active</th><th>Overdue</th></tr></thead><tbody>{workspaceData.workload?.map(x=><tr key={x.id}><td>{x.display_name}</td><td>{x.active}</td><td>{x.overdue}</td></tr>)}</tbody></table></div></section><section className="wa-panel"><h2>Assigned queue</h2>{workspaceData.queue?.map(x=><p key={x.reference}><button className="lead-name" onClick={()=>void run(()=>open(x.reference))}>{x.name}</button>{x.organization&&<small> · {x.organization} {x.designation}</small>} · {date(x.due)}</p>)}</section></section>}
  {page==='leads-reports'&&workspaceData&&<section className="lead-special"><div className="lead-columns"><section className="wa-panel"><h2>Conversion funnel</h2>{workspaceData.funnel?.map(x=><p key={x.status}>{x.status} · {x.count}</p>)}</section><section className="wa-panel"><h2>Follow-up performance</h2>{Object.entries(workspaceData.followups??{}).map(([k,v])=><p key={k}>{k} · {v}</p>)}</section></div><section className="wa-panel"><h2>Employee performance</h2><div className="wa-table-scroll"><table><thead><tr><th>Employee</th><th>Assigned</th><th>Qualified</th><th>Closed</th></tr></thead><tbody>{workspaceData.employees?.map(x=><tr key={x.display_name}><td>{x.display_name}</td><td>{x.assigned}</td><td>{x.qualified}</td><td>{x.closed}</td></tr>)}</tbody></table></div></section></section>}
  {auditPage&&<section className="wa-panel lead-audit">
   <div className="lead-section-heading"><h2>Activity &amp; Audit</h2><span className="lead-count">{workspaceData?.total??'—'} events</span></div>
   <form className="lead-audit-toolbar" onSubmit={e=>{e.preventDefault();setActivityFilters({...draft,page:'0'});setReload(n=>n+1)}}>
    <input aria-label="Search activity" placeholder="Search activity" maxLength={254} value={draft.search} onChange={e=>setDraft({...draft,search:e.target.value})}/>
    <select aria-label="Event type" value={draft.event} onChange={e=>setDraft({...draft,event:e.target.value})}><option value="">All event types</option>
     {workspaceData?.events?.map(x=><option key={x} value={x}>{readableEvent(x)}</option>)}</select>
    <select aria-label="Actor" value={draft.actor} onChange={e=>setDraft({...draft,actor:e.target.value})}><option value="">All actors</option>
     {workspaceData?.actors?.map(x=><option key={x.id} value={x.id}>{x.display_name}</option>)}</select>
    <label>From (UTC)<input type="date" max={draft.to||undefined} value={draft.from} onChange={e=>setDraft({...draft,from:e.target.value})}/></label>
    <label>To (UTC)<input type="date" min={draft.from||undefined} value={draft.to} onChange={e=>setDraft({...draft,to:e.target.value})}/></label>
    <button>Apply</button><button type="button" onClick={()=>{const empty={search:'',event:'',actor:'',from:'',to:'',page:'0'};setDraft(empty);setActivityFilters(empty);setReload(n=>n+1)}}>Clear filters</button>
    {workspaceData?.canExport&&<button type="button" disabled={busy||!workspaceData.total} onClick={()=>void run(async()=>{
     const {csv}=await api<{csv:string}>({op:'activity',filters:activityFilters,export:true});const a=document.createElement('a');
     a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='lead-activity-audit.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    })}>Export filtered metadata</button>}
   </form>
   {workspaceData?.total===0&&<p>No matching events.</p>}
   <div className="lead-audit-list">{workspaceData?.rows?.map(item=>{
    const key=String(item.kind)+':'+String(item.id);
    return <article key={key} className="lead-audit-event"><span className="lead-event-icon">{item.kind==='audit'?'✓':'•'}</span><div>
     <button type="button" className="lead-name" aria-expanded={item===activitySelected} onClick={()=>setSelectedEvent(item===activitySelected?'':key)}>{readableEvent(String(item.action))}</button>
     <p>{String(item.display_name)} · {date(String(item.created_at))} · {String(item.kind)}</p>
     {item===activitySelected&&<dl>{Object.entries(item).map(([k,v])=><div key={k}><dt>{k.replaceAll('_',' ')}</dt><dd>{String(v??'—')}</dd></div>)}</dl>}
    </div></article>
   })}</div>
   <div className="lead-controls"><button disabled={!Number(activityFilters.page)} onClick={()=>setActivityFilters(x=>({...x,page:String(Number(x.page)-1)}))}>Previous</button>
    <span>Page {Number(activityFilters.page)+1}</span><button disabled={(Number(activityFilters.page)+1)*(workspaceData?.limit??50)>=(workspaceData?.total??0)} onClick={()=>setActivityFilters(x=>({...x,page:String(Number(x.page)+1)}))}>Next</button></div>
  </section>}
  {page==='leads-settings'&&<section className="lead-settings-grid"><section className="wa-panel"><h2>Workspace capabilities</h2><p>These controls are governed by your assigned Leads permissions and existing integrations.</p><dl><div><dt>Lead records</dt><dd>Website enquiries and existing lead workflow records</dd></div><div><dt>Assignment</dt><dd>Available where your role includes assignment permissions</dd></div><div><dt>Communications</dt><dd>Existing WhatsApp, email and call handoff workspaces</dd></div><div><dt>Retention</dt><dd>Managed separately on the Retention Policy page</dd></div></dl></section><section className="wa-panel"><h2>Display preferences</h2><p>Column visibility is stored locally for this browser on directory pages. No server configuration is changed.</p><p>Authentication, MFA, RBAC, RLS and audit protections remain enforced by the existing administration service.</p></section></section>}
  <fieldset disabled={busy} hidden={!directoryPage}>
    {page==='leads-all'&&<div className="lead-compact-counts">{Object.entries(list?.metrics??{}).filter(([k])=>['Total','New','Unassigned','Follow-ups due'].includes(k)).map(([k,v])=><span key={k}><b>{v}</b>{k}</span>)}</div>}
    <form className="lead-controls" onSubmit={e=>{e.preventDefault();setOffset(0);setFilters({...filters,...Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>,view:filters.view})}}>
    <div className="lead-filter-bar"><label className="lead-search">Search leads<input name="search" defaultValue={filters.search} placeholder="Search by lead name, reference, contact or category" maxLength={254}/></label><button>Apply filters</button><button type="button" onClick={()=>setReload(n=>n+1)}>Refresh</button><button type="button" onClick={()=>setAdvancedOpen(v=>!v)} aria-expanded={advancedOpen}>{advancedOpen?'Hide':'Show'} advanced filters</button></div>
    {advancedOpen&&<div className="lead-advanced-grid">{!group&&<label>Business category<select name="business" defaultValue={filters.business}><option value="">All categories</option>{Object.entries(leadGroups).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}{['country','category','page'].map(k=><label key={k}>{k}<input name={k} defaultValue={filters[k]} maxLength={254}/></label>)}{Object.entries({status:['new','contacted','qualified','closed'],priority:['normal','high','urgent'],channel:['Website','Contact','AMITY AI',...origins],sort:['recent','oldest','activity','priority','status','followup']}).map(([k,choices])=><label key={k}>{k}<select name={k} defaultValue={filters[k]}>{k!=='sort'&&<option value="">Any</option>}{choices.map(v=><option key={v}>{v}</option>)}</select></label>)}
    <label>Coordinator<select name="assigned_to" defaultValue={filters.assigned_to}><option value="">Any</option>{owners.map(o=><option key={o.id} value={o.id}>{o.display_name}</option>)}</select></label>{['from','to'].map(k=><label key={k}>{k} (UTC)<input type="date" name={k} defaultValue={filters[k]}/></label>)}</div>}
    {allowed('export')&&<button type="button" disabled={!list?.total} onClick={()=>void run(download)}>Export applied results · workflow only</button>}
    {tablePage&&<><button type="button" aria-pressed={selecting} onClick={()=>{selectMode(!selecting);setSelected([])}}><Icon name="lead-select" size={17}/>{selecting?'Done · '+selectedPage.length+' selected':'Select'}</button><button type="button" onClick={()=>setColumnMenu(v=>!v)} aria-expanded={columnMenu}>Columns</button>{columnMenu&&<span className="column-menu">{columns.map(c=><label key={c}><input type="checkbox" checked={visibleColumns.includes(c)} disabled={c==='lead'} onChange={()=>toggleColumn(c)}/>{c}</label>)}</span>}
    {allowed('bulk_assign')&&selectedPage.length>0&&<><select aria-label="Bulk coordinator" value={bulk} onChange={e=>assignBulk(e.target.value)}><option value="">Unassign</option>{owners.map(o=><option key={o.id} value={o.id}>{o.display_name}</option>)}</select><button type="button" onClick={()=>void bulkAssign()}>Bulk assign ({selectedPage.length})</button><button type="button" onClick={()=>setSelected([])}>Clear selection</button></>}</>}
   </form>
     {!list?!error&&<p className="lead-skeleton" role="status">Loading leads…</p>:page==='leads-pipeline'?<section className="lead-kanban" aria-label="Lead pipeline board">{(['new','contacted','qualified','closed'] as LiveStage[]).map(column=><section className="wa-panel lead-kanban-column" key={column} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const id=e.dataTransfer.getData('text/plain'),lead=list.rows.find(x=>x.reference===id);if(lead&&lead.status!==column)void moveLead(lead,column)}}><h2>{column} <span>({list.rows.filter(x=>x.status===column).length})</span></h2>{list.rows.filter(x=>x.status===column).map(x=><article className="lead-kanban-card" key={x.reference} draggable onDragStart={e=>e.dataTransfer.setData('text/plain',x.reference)}><button className="lead-name" onClick={()=>void run(()=>open(x.reference))}>{x.name}</button>{x.organization&&<small> · {x.organization} {x.designation}</small>}<small>{x.country} · {x.priority}</small><small>{date(x.due)}</small><div className="lead-kanban-actions" aria-label={`Move ${x.name}`}>{(['new','contacted','qualified','closed'] as LiveStage[]).filter(v=>allowed('update')&&!x.archived_at&&v!==x.status&&transitions[x.status].includes(v)).map(v=><button type="button" key={v} onClick={()=>void moveLead(x,v)}>Move to {v}</button>)}</div></article>)}</section>)}</section>:page==='leads-followups'?<section className="wa-panel lead-calendar" aria-label="Follow-up calendar"><h2>Follow-ups</h2>{Object.entries(list.rows.filter(x=>x.due).reduce<Record<string,Lead[]>>((groups,x)=>{const key=new Date(x.due!).toISOString().slice(0,10);(groups[key]??=[]).push(x);return groups},{})).sort(([a],[b])=>a.localeCompare(b)).map(([day,rows])=><section key={day}><h3>{new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined,{dateStyle:'full',timeZone:'UTC'})}</h3>{rows.map(x=><p key={x.reference}><button className="lead-name" onClick={()=>void run(()=>open(x.reference))}>{x.name}</button>{x.organization&&<small> · {x.organization} {x.designation}</small>} · {date(x.due)}</p>)}</section>)}{!list.rows.some(x=>x.due)&&<p>No scheduled follow-ups on this page.</p>}</section>:<section className="wa-panel">
    {cases?<CaseTable rows={list.rows.map(x=>({id:x.reference,title:x.name,stage:x.case_stage||stage(x),due:x.case_due??x.due,coordinator:list.owners.find(o=>o.id===x.case_owner)?.display_name??x.coordinator??'Unassigned',next:x.next_action,details:<small>{[leadGroups[x.business],x.organization,x.designation,x.email,x.phone,x.city,x.country,x.category,x.channel,x.priority,date(x.updated_at)].filter(Boolean).join(' · ')}</small>}))} total={list.total} offset={offset} go={setOffset} open={activate}/>:<>
    <div className="wa-table-scroll" tabIndex={0} role="region" aria-label="Lead directory"><table><thead><tr>{selecting&&<th><input type="checkbox" aria-label="Select current page" checked={list.rows.length>0&&selectedPage.length===list.rows.length} onChange={e=>setSelected(e.target.checked?[...new Set([...selected,...list.rows.map(x=>x.reference)])]:selected.filter(x=>!list.rows.some(y=>y.reference===x)))}/></th>}{visibleColumns.map(c=><th key={c}>{c==='lead'?'Lead':c.replaceAll('_',' ')}</th>)}</tr></thead>
    <tbody>{list.rows.map(x=><tr key={x.reference} className="lead-row" tabIndex={0} aria-selected={selecting?selected.includes(x.reference):undefined} onClick={e=>{if(!(e.target as Element).closest('input,button,a,select,textarea')){e.currentTarget.focus();activate(x.reference)}}} onKeyDown={e=>{if(e.currentTarget===e.target&&['Enter',' '].includes(e.key)){e.preventDefault();activate(x.reference)}}}>{selecting&&<td><input type="checkbox" aria-label={`Select ${x.name}`} checked={selected.includes(x.reference)} onChange={e=>setSelected(v=>e.target.checked?[...v,x.reference]:v.filter(id=>id!==x.reference))}/></td>}{visibleColumns.map(c=><td key={c}>{c==='lead'?<><strong>{x.name}</strong><small>{leadGroups[x.business]}</small>{x.organization&&<small> · {x.organization} {x.designation}</small>}</>:c==='contact'?<>{x.email||'—'}<br/><span className="lead-secondary">{x.phone||'No phone'}</span></>:c==='country'?[x.city,x.country].filter(Boolean).join(', '):c==='enquiry'?x.category:c==='channel'?x.channel:c==='assignee'?(x.case_owner?list.owners.find(o=>o.id===x.case_owner)?.display_name||'Reassign':x.coordinator||'Unassigned'):c==='status'?<span className={`lead-status-pill stage-${x.status}`}>{x.case_stage||stage(x)}</span>:c==='priority'?<span className={`lead-priority priority-${x.priority}`}>{x.priority}</span>:c==='activity'?date(x.updated_at):<>{date(x.case_due??x.due)}{x.due&&Date.parse(x.due)<Date.now()&&!x.archived_at&&x.status!=='closed'&&<strong> Overdue</strong>}</>}</td>)}</tr>)}</tbody></table></div>
    {!list.rows.length&&<p>No matching leads on this page.</p>}
    <div className="lead-controls"><button disabled={!offset} onClick={()=>setOffset(offset-25)}>Previous</button> Page {offset/25+1} · {list.total} results <button disabled={offset+25>=list.total} onClick={()=>setOffset(offset+25)}>Next</button></div>
   </>}
   </section>}
  </fieldset>
  {head&&<dialog ref={detailDialog} onClick={e=>{if(e.target===e.currentTarget)closeDetail()}} className="lead-detail-modal" aria-labelledby="lead-detail-title" onCancel={e=>{e.preventDefault();closeDetail()}}>
   <div className="lead-modal-shell" ><header className="lead-modal-header"><div><span className="lead-avatar">{head.name.split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase()}</span><div><h2 id="lead-detail-title">{head.name}</h2><p>{head.code} · {head.country} · {leadGroups[head.business]}</p></div></div><div className="lead-modal-head-actions">{modalTab==='overview'&&!editOpen&&r?.editable&&<button type="button" className="lead-edit-button" onClick={()=>{setEditOpen(true);detailDialog.current?.querySelector('.lead-body')?.scrollTo(0,0)}}>Edit Lead</button>}<button type="button" data-lead-close className="lead-modal-close" aria-label="Close lead details" onClick={closeDetail}><Icon name="lead-x" size={22}/></button></div></header>
   <div className="lead-modal-status"><span className={`lead-status-pill stage-${head.status}`}>{stage(head)}</span><span className={`lead-priority priority-${head.priority}`}>{head.priority}</span><span>{head.coordinator||'Unassigned'}</span></div>
    <nav className="lead-modal-tabs" aria-label="Lead details">{Object.entries({overview:'Overview',enquiry:'Enquiry Details',communication:'Communication',workflow:'Workflow',activity:'Activity',followups:'Follow-ups',...(allowed('notes')?{notes:'Notes'}:{}),...(head.case_id?{case:'Patient Case'}:{})}).map(([k,label])=><button key={k} aria-selected={modalTab===k} onClick={()=>tab(k)}>{label}</button>)}</nav>
    {error&&<p role="alert" className="wa-error">{error}</p>}
    <div className="lead-body" inert={saving.current}>
    {(!r||waiting)&&<div className="lead-skeleton" role="status">{error?<button onClick={()=>{setError('');again(x=>x+1)}}>Retry</button>:<>Loading {editOpen?'editor':modalTab}…<i/><i/><i/></>}</div>}
    {r&&detail&&!waiting&&<>
    {modalTab==='overview'&&!editOpen&&<section className="lead-detail-grid"><section className="wa-panel"><h2>Contact information</h2><dl><div><dt>Organization</dt><dd>{r.organization||'—'} {r.designation}</dd></div><div><dt>Lead name</dt><dd>{r.name}</dd></div><div><dt>Country</dt><dd>{r.country}</dd></div><div><dt>Email</dt><dd>{r.email||'—'}</dd></div><div><dt>Mobile</dt><dd>{r.phone||'—'}</dd></div><div><dt>Preferred communication language</dt><dd>{r.language||'—'}</dd></div><div><dt>Website interface language</dt><dd>{'interface_language' in r?String(r.interface_language??'—'):'—'}</dd></div><div><dt>Preferred method</dt><dd>{r.method||'—'}</dd></div></dl></section><section className="wa-panel"><h2>Coordination</h2><dl><div><dt>Status</dt><dd>{stage(r)}</dd></div><div><dt>Priority</dt><dd>{r.priority}</dd></div><div><dt>Coordinator</dt><dd>{r.coordinator||'Unassigned'}</dd></div><div><dt>Next follow-up</dt><dd>{date(r.due)}</dd></div><div><dt>Category</dt><dd>{leadGroups[r.business]}</dd></div><div><dt>Source</dt><dd>{r.channel}</dd></div><div><dt>Enquiry</dt><dd>{r.category}</dd></div></dl></section></section>}
    {modalTab==='enquiry'&&<section className="wa-panel"><h2>Current operational details</h2>
     {r.manual_details&&<p>{r.manual_details.entity} · {r.manual_details.permission} · {r.manual_details.consentSource} · {r.manual_details.evidence} · {r.manual_details.sourceDetail}</p>}<dl className="lead-pairs">{r.fields.map(f=>{const v=r.operational_details?.[f.key]??f.value;return v||f.value?<div key={f.key}><dt>{f.label}</dt><dd>{f.key==='timezone'&&v?zoneLabel(v,new Date()):f.choices?.[v]??(v||'Removed')}{v!==f.value?' · corrected':''}</dd></div>:null})}</dl>
     <details><summary>Original submission · read only</summary><p>{r.channel} {r.page} · {String(r.website_details?.category??r.manual_details?.service??'Callback')} · {String(r.website_details?.department??'')} · Consent {r.consent_version} · {date(r.created_at)}</p>
     <dl>{r.fields.filter(f=>f.value).map(f=><div key={f.key}><dt>{f.label}</dt><dd>{f.key==='timezone'?zoneLabel(f.value,new Date()):f.choices?.[f.value]??f.value}</dd></div>)}{Object.entries(r.website_details?.preferences??{}).map(([k,v])=><div key={k}><dt>{k.replaceAll('_',' ')}</dt><dd>{Array.isArray(v)?v.join(', '):String(v)}</dd></div>)}</dl></details></section>}
    {modalTab==='communication'&&<section className="wa-panel"><h2>{r.name}</h2><p>{r.organization} {r.designation} · {r.email} · {r.phone}</p>
    <p>Service permission: {r.manual_details?.permission??'Original enquiry only'} · No marketing permission implied.</p>
    <div className="lead-controls"><button onClick={()=>contactMode(true)}>Enquiry Contacts</button>
    {!owner&&allowed('call')&&allowed('contact')&&!r.archived_at&&r.phone&&r.contact_until&&<label>Log call outcome<select disabled={busy} value="" onChange={e=>{if(e.target.value)save('call',e.target.value)}}><option value="">Select outcome</option>{['Reached','No answer','Call back requested','Wrong number','Declined'].map(x=><option key={x}>{x}</option>)}</select></label>}
    {!r.archived_at&&r.handoff&&(['whatsapp','email','call-management'] as const).map(channel=><button key={channel} disabled={busy||!(channel==='email'?r.email:channel==='whatsapp'?r.whatsapp||r.phone:r.phone)} onClick={()=>{const go=(revision:number)=>void run(async()=>{
     await api({op:'handoff',id:r.reference,revision,value:channel});invalidateLeadCache(userId,r.reference);transfer?.(channel,r.reference);
    });if(dirty)leave(()=>go(lastRevision.current??r.revision));else go(r.revision)}}>{channel==='whatsapp'?<><Icon name="whatsapp" variant="brand"/> WhatsApp</>:channel==='email'?'Email composer':'Call management'}</button>)}
    {r.editable&&!r.phone&&<button onClick={()=>{tab('overview');setEditOpen(true)}}>Add contact number</button>}</div>
    {contacts&&<dialog ref={contactDialog} className="lead-contact" aria-label="Enquiry contact" onCancel={()=>contactMode(false)}>
     <button className="lead-modal-close" aria-label="Close contact" onClick={()=>contactMode(false)}><Icon name="lead-x" size={22}/></button><h2>{r.name}</h2><p>{r.organization} {r.designation} · {r.country}</p>
     <p>Mobile: {r.phone||'—'} · WhatsApp: {r.whatsapp||r.phone||'—'}</p><p>{r.email}</p><p>Prefers {r.method} · {r.language} · {r.manual_details?.permission??'Service enquiry only'}</p>
     <p>Linked by enquiry reference · {r.code}. Corrections sync to authorized Enquiry Contacts.</p>
     <div className="lead-controls">{[r.phone,r.email].map((v,i)=>v&&<button key={i} onClick={async e=>{const button=e.currentTarget;try{await navigator.clipboard.writeText(v);button.textContent='Copied'}catch{button.textContent='Select and copy manually'}}}>Copy {i?'email':'phone'}</button>)}
     {r.editable&&<button onClick={()=>{contactMode(false);tab('overview');setEditOpen(true)}}>Edit contact</button>}<button onClick={()=>contactMode(false)}>Communication options</button></div></dialog>}
    </section>}
    {modalTab==='case'&&<section className="wa-panel"><h2>Coordination</h2><p>{r.coordinator||'Unassigned'} · {r.priority} · Follow-up: {date(r.due)}</p>
    {r.case_id&&<CaseDetail stage={r.case_stage} due={r.case_due} next={r.next_action} owner={r.case_owner} owners={owners} bind={!r.case_closed&&!r.archived_at?bind:undefined}>
     <p>Policy {r.policy_version??'not set'} · Agreement attested {date(r.consent_at)} · Review {date(r.review_at)}</p>
     {!r.case_closed&&(r.policy_version?<button onClick={()=>{if(confirm('Continued coordination is necessary and authorised?'))save('review','',{confirm:true})}}>Record necessity review</button>:<button disabled={!policy} onClick={()=>consent('adopt')}>Confirm coordination agreement</button>)}
    </CaseDetail>}
    </section>}
    {modalTab==='workflow'&&<section className="wa-panel"><h2>Workflow · {stage(r)}</h2>
    {r.editable&&<div className="lead-edit-form"><label>Lead Category<select {...bind('business')}>{Object.entries(leadGroups).map(([v,name])=><option key={v} value={v}>{name}</option>)}</select></label></div>}
    {!r.archived_at&&r.status!=='closed'&&<>
    {allowed('update')&&<div className="lead-edit-form">
     <label>Lead status / workflow stage<select {...bind('status')}>{[r.status,...transitions[r.status].filter(v=>v!==r.status)].map(v=><option key={v}>{v}</option>)}</select></label>
     <label>Priority<select {...bind('priority')}>{['normal','high','urgent'].map(v=><option key={v}>{v}</option>)}</select></label></div>}
    {allowed(r.assigned_to?'reassign':'assign')&&<div className="lead-controls"><label>Coordinator<select {...bind('assigned')}><option value="">Unassigned</option>{r.assigned_to&&!owners.some(o=>o.id===r.assigned_to)&&<option value={r.assigned_to}>{r.coordinator}</option>}{owners.map(o=><option key={o.id} value={o.id}>{o.display_name}</option>)}</select></label><label>Assignment reason<input {...bind('reason')} maxLength={500}/></label></div>}
    {r.status==='qualified'&&<div className="lead-controls">{allowed('update')&&!r.proposal_at&&<button onClick={()=>{if(confirm('Confirm proposal was already sent?'))save('proposal')}}>Record sent proposal</button>}
    {allowed('convert')&&!r.case_id&&r.business==='patients'&&r.website_details&&<form onSubmit={e=>{e.preventDefault();consent('convert',String(new FormData(e.currentTarget).get('owner')||userId))}}>{!!owners.length&&<label>Case coordinator<select required name="owner" defaultValue={r.assigned_to??userId}>{owners.map(o=><option key={o.id} value={o.id}>{o.display_name}</option>)}</select></label>}<button disabled={!policy}>Convert to patient case</button></form>}</div>}
    </>}
    {allowed(r.archived_at?'restore':'archive')&&(!r.case_id||r.case_closed||r.archived_at)&&<button onClick={()=>{if(confirm(r.archived_at?'Restore this lead?':'Archive this lead?'))save(r.archived_at?'restore':'archive')}}>{r.archived_at?'Restore':'Archive'}</button>}
    </section>}
    {['workflow','notes'].includes(modalTab)&&allowed('notes')&&!r.archived_at&&<div className="lead-controls"><label>Internal note · no clinical details<textarea {...bind('note')} maxLength={2000}/></label></div>}
    {modalTab==='followups'&&<section className="wa-panel"><h2>Next follow-up</h2><p>{r.due?date(r.due):'None scheduled'}</p>
    {allowed('followups')&&!r.archived_at&&r.status!=='closed'&&<div className="lead-controls"><label>Local time · {zoneLabel(Intl.DateTimeFormat().resolvedOptions().timeZone,new Date(value('time')||r.due||Date.now()))}<input type="datetime-local" {...bind('time')}/></label>
    {r.due&&<><label><input type="checkbox" checked={!!value('complete')} onChange={e=>put('complete',e.target.checked?'Yes':'')}/>Complete follow-up</label><label>Outcome<input {...bind('outcome')} maxLength={500}/></label></>}</div>}</section>}
    {['activity','notes','followups'].includes(modalTab)&&<section className="wa-panel"><h2>{modalTab==='activity'?'Activity':modalTab==='notes'?'Notes':'Follow-up history'}</h2>
    {detail.activity.filter(x=>modalTab==='activity'||(modalTab==='notes'?x.action==='note':['schedule','complete'].includes(x.action))).map((x,i)=><article className="lead-modal-activity" key={i}><strong><Icon name={x.action==='assign'?'account':x.action==='schedule'?'alerts':x.action==='complete'?'lead-select':'leads-activity'}/> {readableEvent(x.action)}</strong><small>{x.display_name} · {date(x.created_at)}</small>{x.detail&&<p>{x.action==='schedule'&&Number.isFinite(Date.parse(x.detail))?date(x.detail):x.detail.replace(/[a-f0-9]{8}-[a-f0-9-]{27}/gi,id=>owners.find(o=>o.id===id)?.display_name??'Linked record')}</p>}</article>)}
    {modalTab==='activity'&&detail.caseAssignments?.map((x,i)=><p key={'case-'+i}>{date(x.created_at)} · Case coordinator: {x.previous_name||'Unassigned'} → {x.new_name||'Unassigned'} · {x.reason}</p>)}
    {modalTab==='activity'&&detail.assignments.map((x,i)=><p key={i}>{date(x.created_at)} · {x.previous_name||'Unassigned'} → {x.new_name||'Unassigned'} · {x.reason}</p>)}
    </section>}
      {editOpen&&r.editable&&<section className="lead-edit-panel"><h2>Edit operational details</h2>
       <p>Non-clinical corrections only. Original submission and consent remain unchanged.</p>
       <form className="lead-edit-form" autoComplete="off" onSubmit={e=>e.preventDefault()}>{r.fields.map(f=>{
       const key=f.key==='business'?'business':'field:'+f.key,v=value(key);
       return <label key={key}>{f.label}
        {f.key==='timezone'?<Zone name={f.key} value={v} onChange={x=>put(key,x)}/>:f.key==='country'?<Choice name={f.key} label={f.label} value={v} onChange={x=>put(key,x)} options={[...new Set([v,...countries,'Other'])]} required/>:f.choices?<select {...bind(key)}>{Object.entries(f.choices).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>:<input name={f.key} type={f.key==='email'?'email':'text'} {...bind(key)} maxLength={f.max}/>}</label>})}
      </form></section>}
    </>}
    </div>
    <footer className="lead-footer"><small role="status">{dirty?'Unsaved changes':saved}</small><button type="button" disabled={busy||(!dirty&&!editOpen)} onClick={reset}>{editOpen?'Cancel':'Reset'}</button><button type="button" className="lead-primary" disabled={busy||!dirty} onClick={()=>persist()}>{saving.current?'Saving…':'Save Changes'}</button></footer>
    {warning&&<dialog ref={confirmDialog} className="lead-unsaved" aria-labelledby="unsaved-heading" onCancel={e=>{e.preventDefault();if(!busy)warn(false)}}>
     <h2 id="unsaved-heading">Unsaved changes</h2>
     <div className="lead-diffs">{plan?.rows.map(row=><div key={row.key}><strong>{row.label}</strong><span>{row.previous}</span><span>→ {row.proposed}</span></div>)}</div>
     <div className="lead-decision"><button disabled={busy} onClick={()=>{warn(false);exit.current=null}}>Continue Editing</button><button disabled={busy} onClick={finish}>Discard Changes</button><button disabled={busy} className="lead-primary" onClick={()=>persist(true)}>Save &amp; Close</button></div>
    </dialog>}
  </div></dialog>}
 </main>;
}
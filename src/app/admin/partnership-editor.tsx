'use client';
import {useEffect,useRef,useState} from 'react';
import {currencies,models,stages,types,type Fields} from '../../lib/admin/partnership';
import {canRead,moduleHref,type CommandActor} from './command-navigation';
import {useOutreachTransfer} from './outreach-transfer';
import {label,Pager,text,useData,type Call,type Row} from './hospital-partnerships';


import {Issues,Hint,validate,contextual} from './partnership-validation';
import {reference} from './hospital-partnerships';
import {HospitalImage,useHospitalImages} from './hospital-media';
import {CommercialForm,TermsSummary,VersionTitle,dateText} from './partnership-commercial';
import {Brief,Activity,phases,steps} from './partnership-guide';
type Props={receipt:string;initial:number;actor:CommandActor;can:(k:string)=>boolean;id:string;site:string;call:Call;close:()=>void;saved:(key:string,notice:string,target:number)=>void};
const names:Fields={versionRef:'Linked commercial proposal',response:'Hospital response · no confidential values',scope:'Contractual scope',organization:'Group / legal entity',custom:'Custom type',notes:'Operational notes · no commercial values',preparation:'Preparation reference',signatories:'Proposed signatories',execution:'Execution requirements',summary:'Operational summary · keep financial details in Terms',warning:'Renewal warning (days)',renewal:'Renewal reminder date',starts:'Effective from',expires:'Expires on',basis:'Calculation basis (net / gross / eligible services)',applies:'Applicable scope reference',priority:'Precedence (0–999)',override:'Override rule · higher replaces lower, never stacks',tiers:'Marginal tiers · upper bound:rate, e.g. 1000:5,*:8',rate:'Rate %',taxRate:'Additive tax %',amount:'Illustrative eligible amount',reviewNote:'Review reference / rejection reason',deadline:'Settlement deadline',cycle:'Payment cycle',reference:'Supporting reference'};
const options:Record<string,string[]>={model:models,currency:currencies,review:['Pending','Under review','Accepted','Rejected'],stage:stages,cycle:['Per transaction','Weekly','Monthly','Quarterly','Annual','Custom'],legal:['Pending','Cleared','Rejected'],ethics:['Pending','Cleared','Rejected'],taxReview:['Pending','Cleared','Rejected']};
function Compare({before,after}:{before:Row;after:Row}){
 const flat=(x:Row)=>({...x,...x.details as Row,details:null,organization:null,hospital_slug:null,updated_at:null,id:null});
 const old:Row=flat(before),now:Row=flat(after);
 return <div className="pt-scroll"><table><thead><tr><th>Field</th><th>Previous</th><th>Revised</th></tr></thead><tbody>{Object.keys({...old,...now}).filter(k=>text(now[k])||text(old[k])).map(k=><tr key={k}><td>{names[k]||label(k)}</td><td>{text(old[k])||'—'}</td><td><span className={text(old[k])!==text(now[k])?'pt-change':''}>{text(now[k])||'—'}</span></td></tr>)}</tbody></table></div>;
}
function Lookup({call,id,kind,onPick}:{call:Call;id:string;kind:string;onPick:(r:Row)=>void}){
 const [q,set]=useState(''),[query,search]=useState('');
 useEffect(()=>{const t=setTimeout(()=>search(q),280);return ()=>clearTimeout(t)},[q]);
 const {rows,status}=useData(call,{op:'lookup',id,kind,q:query});
 return <section><input placeholder={'Search '+kind} value={q} onChange={e=>set(e.target.value)}/>{status}<div className="pt-picks">{rows.map(r=><button key={text(r.id)} onClick={()=>onPick(r)}>{text(r.name)}</button>)}{!status&&!rows.length&&'No available matches.'}</div></section>;
}
export default function PartnershipEditor({receipt,initial,id,site,actor,call,can,close,saved}:Props){
 const fresh=id.startsWith('new'),dialog=useRef<HTMLDialogElement>(null),handoff=useOutreachTransfer(actor);
 const [tab,show]=useState(fresh?'Create':'Overview'),[f,set]=useState<Fields>({stage:'Discussion'}),[dirty,mark]=useState(false),[busy,lock]=useState(false),[error,note]=useState(''),[offset,move]=useState(0),[chosen,pick]=useState<Row>(),[list,assign]=useState<Row[]>([]),[lines,result]=useState<string[]>([]),[slug,hospital]=useState(site),[template,choose]=useState('Discussion'),[query,search]=useState('');
 const submitting=useRef(false),[issues,flag]=useState<Fields>({}),[confirmed,record]=useState(0);
 useEffect(()=>{
  if(!error)return;
  const root=dialog.current,first=root?.querySelector<HTMLElement>('.pt-hint');
  root?.querySelectorAll<HTMLDetailsElement>('details:has(.pt-hint)').forEach(d=>{d.open=true});
  const group=first?.closest<HTMLElement>('[data-pt-field],label');
  const control=group?.querySelector<HTMLElement>('select,textarea,input:not([readonly]):not([type=search]),button');
  const target=control||root?.querySelector<HTMLElement>('.pt-failure');
  if(control&&first){control.setAttribute('aria-invalid','true');control.setAttribute('aria-describedby',first.id)}
  target?.focus({preventScroll:true});target?.scrollIntoView({block:'center'});
  return ()=>{control?.removeAttribute('aria-invalid');control?.removeAttribute('aria-describedby')};
 },[issues,error]);
 function clear(){note('');flag({})}
 const memory='welmity:partnership:'+actor.id+':'+id;
 const allowed=(n:number)=>n===14?can('history'):n>=6&&n<=9?can('financial')&&(n!==8||can('calculate'))&&(n!==9||can('review')):true;
 const [step,stepTo]=useState(fresh?2:initial||1),[epoch,bump]=useState(0),[notice,say]=useState(receipt),flights=useHospitalImages();
 useEffect(()=>{if(!fresh&&!initial&&actor.id)try{const n=Number(localStorage.getItem(memory));if(steps[n]&&allowed(n))stepTo(n)}catch{}},[]);
 useEffect(()=>{if(!fresh&&actor.id)try{localStorage.setItem(memory,String(step))}catch{}},[step,memory]);
 useEffect(()=>{dialog.current?.querySelector('nav [aria-current]')?.scrollIntoView({block:'nearest',inline:'nearest'})},[step]);
 const {data,status}=useData(call,fresh?null:{op:'detail',id,epoch});const p:Row=data?.item??{},details=(p.details??{}) as Fields;
 const terms=[6,7,8,9].includes(step)&&!chosen&&tab==='Overview',history=[1,4,5,14].includes(step)&&can('history')&&tab==='Overview';
 const secondary=useData(call,terms||history?{op:terms?'terms':'history',kind:step===4?'negotiate':step===5?'communicate':'',id,offset,epoch}:null);
 const managers=(p.managers??[]) as Row[],reps=(p.representatives??[]) as Row[],orgs=(p.orgs??[]) as Row[],legacy=(p.legacy??[]) as Row[];
 const operation:Fields={Create:'create',Edit:'edit',Lifecycle:'stage',Managers:'assign',Representatives:'assign',Renewals:'renew','Log round':'negotiate','Log communication':'communicate','New terms':'commercial',Amend:'commercial',Review:'review',Preview:'calculate'};
 const op=operation[tab];
 useEffect(()=>{const d=dialog.current;d?.showModal();return ()=>d?.close()},[]);
 useEffect(()=>{const stop=(e:BeforeUnloadEvent)=>{if(dirty||busy){e.preventDefault();e.returnValue=true}};addEventListener('beforeunload',stop);return ()=>removeEventListener('beforeunload',stop)},[dirty,busy]);
 const leave=()=>!busy&&(!dirty||confirm('Discard unsaved changes?'));
 const available=steps.map((_,n)=>n).filter(n=>n&&allowed(n));
 const next=available.find(n=>n>step),prev=available.filter(n=>n<step).pop();
 const versions=(p.versions||[]) as Row[],latest=versions[0];
 function go(k:string,row?:Row,n=step,defaults:Fields={},persisted=false){
  if(!persisted&&!leave())return;clear();say('');mark(false);result([]);show(k);pick(row);move(0);search('');stepTo(n);
  assign(k==='Managers'?managers:reps);
  set(k==='Edit'?{...details,scope:text(p.name)}:k==='Renewals'?{...details,...Object.fromEntries(['warning','renewal','starts','expires'].map(v=>[v,text(p[v])]))}:k==='New terms'?{currency:'INR',priority:'0',scope:'Campus',applies:text(p.hospital),state:'Draft'}:row?{...row.terms as Fields,state:k==='Review'?row.state==='Agreed'?'Awaiting execution':'Agreed':'Revised'}:{follow_up:text(p.follow_up),...defaults});
  dialog.current?.querySelector('article')?.scrollTo(0,0);
 }
 function update(k:string,v:string){
  clear();if(tab!=='Preview')mark(true);
  else if(k==='currency'||k==='amount'){
   const currency=text((chosen?.terms as Fields|undefined)?.currency);
   if((k==='currency'?v:f.currency)!==currency)flag({currency:'Choose '+currency+' for this version. No conversion is available.'});
  }
  result([]);set({...f,[k]:v})}
 function field(k:string,choices=options[k]){
  const value=f[k]||'',change=(e:{target:{value:string}})=>update(k,e.target.value);
  return <label key={k}>{names[k]||label(k)}{choices?<select value={value} onChange={change}><option value="">Select…</option>{choices.map(v=><option key={v}>{v}</option>)}</select>:['notes','privateNotes','tiers','included','excluded','adjustments','scopeExceptions','hospitalExceptions','renewalRequirements'].includes(k)?<textarea value={value} onChange={change}/>:<input type={['starts','expires','renewal','effective','follow_up'].includes(k)?'date':'text'} value={value} onChange={change}/>}<Hint name={k}/></label>;
 }
 const fields=(keys:string[])=>keys.map(k=>field(k));
 const select=(k:string,rows:Row[])=> <label>{names[k]||label(k)}<select value={f[k]||''} onChange={e=>update(k,e.target.value)}><option value="">Not linked</option>{rows.map(r=><option key={text(r.id)} value={text(r.id)}>{text(r.name)} {text(r.kind)}</option>)}</select><Hint name={k}/></label>;
 const jump=(n:number)=>go('Overview',undefined,n);
 async function submit(advance=false,draft=false){
  if(submitting.current||busy)return;
  const fields=draft?{...f,state:'Draft'}:f,preview=op==='calculate';
  const invalid=validate(op,fields,slug,text((chosen?.terms as Fields|undefined)?.currency));
  say('');result([]);flag(invalid);
  if(Object.keys(invalid).length){note('Correct the highlighted fields. '+Object.values(invalid).join(' '));return}
  submitting.current=true;lock(true);note('');
  try{
   const response=await call({op,site:slug,id:fresh?'':id,revision:preview?chosen?.revision:p.revision,fields,keys:list.map(x=>x.id),kind:tab==='Managers'?'manager':'representative',arrangement:chosen?.arrangement,version:chosen?.version??0,commercial:f.commercial});
   if(preview){result(response.lines);return}
   const {commercialVersion:v,revision}=response;
   if(!response.id||!Number.isInteger(revision)||(!fresh&&(response.id!==id||revision!==Number(p.revision)+1))||(['commercial','review'].includes(op)&&!v))throw Error('Missing receipt');
   const target=advance&&next?next:step;
   const message=reference(response.id)+' · '+(v?'V'+v.version+' · '+v.model+' · '+v.state:steps[step])+' · revision '+revision;
   mark(false);
   if(!fresh){go('Overview',undefined,target,{},true);record(revision);say(message);bump(x=>x+1)}
   saved(response.id,message,target);
  }catch(e){
   const cause=e as Error&{status?:number};
   const message=!preview&&(!cause.status||cause.status>=500)?'Check the record before retrying. The server did not confirm the outcome.':cause.message;
   flag(contextual(message,op));note(message);
  }finally{submitting.current=false;lock(false)}
 }
 const selected=(f.types||'').split(',').filter(Boolean);
 const kind=tab==='Managers'?'manager':'representative';
 const locked=p.stage==='Terminated';
 const editing=!!op&&tab!=='Preview';
 const prepared=details.preparation&&details.signatories&&details.execution;
 return <dialog className={notice||error?'pt-modal pt-with-feedback':'pt-modal'} ref={dialog} onCancel={e=>{e.preventDefault();if(leave())close()}} aria-label="Guided partnership workspace">
 <header><div className="pt-identity">{p.logo_id?<HospitalImage site={text(p.hospital_slug)} id={text(p.logo_id)} alt={text(p.hospital)} flights={flights}/>:<strong>{text(p.hospital||'H').slice(0,1)}</strong>}<div><small>{fresh?'NEW RELATIONSHIP':text(p.hospital_id)+' · '+reference(id)}</small><h2>{fresh?f.hospital||'Start a discussion':text(p.hospital)||'Partnership'}</h2>{text(p.name)}</div></div>
 {!fresh&&data&&<div className="pt-chips"><span>{text(p.stage)}</span><span>{text(p.provenance)}</span>{can('financial')&&<span>{latest?'V'+latest.version+' · '+latest.state:'No terms'}</span>}<span>{prepared?'Preparation recorded':'Preparation incomplete'} · execution locked</span></div>}</header>
 {(notice||error)&&<div tabIndex={-1} className={error?'pt-feedback pt-failure':'pt-feedback pt-success'} role={error?'alert':'status'}><strong>{error?(tab==='Preview'?'Calculation unavailable':'Save not confirmed'):'✓ Saved'}</strong> {error||notice}</div>}
 <div className="pt-layout"><nav aria-label="Partnership sections">{phases.map(([title,first,last],i)=><section key={title}><strong>Phase {i+1} · {title}</strong>{available.filter(n=>n>=first&&n<=last).map(n=><button key={n} disabled={busy||fresh} aria-current={step===n?'step':undefined} aria-pressed={step===n} onClick={()=>jump(n)}><b>{String(n).padStart(2,'0')}</b>{steps[n]}</button>)}</section>)}</nav>
 <article><div className="pt-sticky"><small>{editing?'Editing · '+tab:'Viewing'}{dirty?' · Unsaved changes':''}</small><h2>{String(step).padStart(2,'0')} · {steps[step]}</h2>{chosen&&<strong>V{text(chosen.version)} · {(chosen.terms as Fields).model} · {(chosen.terms as Fields).currency} · {(chosen.terms as Fields).applies}</strong>}</div>{status}
 {(fresh||data)&&<Issues.Provider value={issues}><fieldset disabled={busy}>
 {tab==='Overview'&&<>
 {[1,11].includes(step)&&<>
 <div className="pt-bar">{canRead(actor,'hospitals')&&<a target="_blank" rel="noopener" href={moduleHref('hospitals')+'&hospital='+encodeURIComponent(text(p.hospital_slug))}>Hospital profile ↗</a>}{!!p.origin&&<a href={moduleHref('hospital-outreach')+'&prospect='+text(p.origin)} target="_blank" rel="noopener">Outreach · WLM-PR-{text(p.origin)} ↗</a>}</div>
 <Brief p={p} can={can} jump={jump} final={step===11}/></>}
 {step===2&&<><p>{text(p.name)} · {details.types} {details.custom}</p><p>{text(orgs.find(r=>r.id===details.organization)?.name)||'No organization linked'} · {details.notes}</p>{can('edit')&&!locked&&<button onClick={()=>go('Edit')}>Edit scope & classifications</button>}</>}
 {step===3&&<><h3>Relationship managers</h3>{managers.map((x,i)=><p key={text(x.id)}>{!i&&p.completeManagers===true?'Primary · ':'Additional · '}{text(x.name)}</p>)}{!managers.length&&'No visible assignments.'}
 <h3>Hospital representatives</h3>{!reps.length&&'No visible representatives.'}{can('communicate')&&<><p>Check consent and authorization separately. Directory details do not grant permission.</p><select value={template} onChange={e=>choose(e.target.value)}><option>Discussion</option><option>Review meeting</option><option>Renewal</option></select></>}
 {reps.map(r=>{const subject=`${template} · ${p.hospital}`,content=`Dear ${r.name},\n\nCould you share a convenient time for a ${template.toLowerCase()} conversation about our relationship with ${p.hospital}?\n\nRegards,\n${actor.display_name}`;return <div className="pt-bar" key={text(r.id)}>{text(r.name)} · {text(r.organization)} {text(r.permission)}{can('communicate')&&!!r.email&&canRead(actor,'email-compose')&&<button onClick={()=>handoff('email-compose',{to:text(r.email),subject,content})}>Compose in Zoho</button>}{can('communicate')&&!!r.phone&&canRead(actor,'whatsapp-inbox')&&<button onClick={()=>handoff('whatsapp-inbox',{phone:text(r.phone)})}>Find WhatsApp conversation</button>}</div>})}
 <div className="pt-bar">{!locked&&can('assign')&&!!p.completeManagers&&<button onClick={()=>go('Managers')}>Assign managers</button>}{!locked&&can('assign')&&!!p.directory&&!!p.completeReps&&<button onClick={()=>go('Representatives')}>Assign representatives</button>}</div></>}
 {[4,5].includes(step)&&<div className="pt-bar">{step===4&&can('negotiate')&&!locked&&<>{['Initial proposal','Counteroffer','Revision','Internal review'].map(kind=><button key={kind} onClick={()=>go('Log round',undefined,4,{kind})}>Record {kind}</button>)}</>}{can('communicate')&&!locked&&['Meeting','Call','Follow-up'].map(kind=><button key={kind} onClick={()=>go('Log communication',undefined,5,{kind})}>{kind==='Follow-up'?'Add follow-up':'Record '+kind}</button>)}<p>Next follow-up · {dateText(p.follow_up)}</p></div>}
 {step===10&&<><p>Proposed signatories · {details.signatories||'Missing'}</p><p>Preparation reference · {details.preparation||'Missing'}</p><p>Execution requirements · {details.execution||'Missing'}</p>{can('edit')&&!locked&&<button onClick={()=>go('Edit')}>Edit preparation details</button>}</>}
 {step===12&&<><h3>{text(p.stage)}</h3><p>Execution is locked. A transition requires a reason, supporting reference and effective date.</p>{!locked&&['edit','suspend','terminate'].some(can)&&<button onClick={()=>go('Lifecycle')}>Record stage change</button>}</>}
 {step===13&&<><p>Validity · {dateText(p.starts)} → {dateText(p.expires)}</p><p>Renewal · {dateText(p.renewal||p.expires)} · {text(p.warning)} days’ warning</p><p>{details.renewalRequirements}</p>{can('renew')&&!locked&&<button onClick={()=>go('Renewals')}>Update renewal</button>}{can('financial')&&<button onClick={()=>jump(7)}>Review amendments →</button>}</>}

 {history&&<><h3>{step===1?'Recent activity':'Timeline'}</h3>{secondary.status}{secondary.data&&!secondary.rows.length&&<p>No recorded activity.</p>}{secondary.rows.slice(0,step===1?3:25).map(r=><section className="pt-box" key={text(r.revision)}><Activity row={r}/><details><summary>Activity details · revision {text(r.revision)}</summary><Compare before={(r.previous??{}) as Row} after={{...r.snapshot as Row,...r.detail as Row}}/></details></section>)}{step!==1&&<Pager offset={offset} set={move} more={secondary.data?.more}/>}</>}
 {terms&&<>{step===6&&can('commercial')&&!locked&&<button className="pt-primary" onClick={()=>go('New terms')}>＋ New arrangement</button>}
 <p>{step===8?'Choose a version to calculate an illustration.':step===9?'Choose a current version for legal, professional ethics and tax review.':'Versions are numbered separately within each arrangement. Saved versions are never overwritten.'}</p>
 {secondary.status}{secondary.data&&!secondary.rows.length&&<p>No commercial versions yet.</p>}
 {secondary.rows.map(r=><section className="pt-box" key={text(r.revision)}><div className="pt-version">{confirmed===r.revision&&<strong className="pt-confirmed">✓ Saved version</strong>}<VersionTitle row={r}/><div className="pt-bar">
 {can('calculate')&&<button onClick={()=>go('Preview',r,8)}>Preview</button>}
 {!!r.latest&&!locked&&can('commercial')&&!['Agreed','Awaiting execution','Terminated'].includes(text(r.state))&&<button onClick={()=>go('Amend',r,6)}>Amend</button>}
 {!!r.latest&&!locked&&can('review')&&r.state!=='Terminated'&&<button onClick={()=>go('Review',r,9)}>Review</button>}</div></div>
 <p>{text(r.employee)||'Restricted employee'} · {text(r.designation)} · {new Date(text(r.happened)).toLocaleString()}</p>
 <details><summary>{r.previous?'View & compare with previous version':'View commercial summary'}</summary><TermsSummary row={r} compare/></details></section>)}<Pager offset={offset} set={move} more={secondary.data?.more}/></>}
 </>}
 {tab==='Edit'&&step===10&&<div className="pt-grid">{fields(['preparation','signatories','execution'])}</div>}
 {(fresh||tab==='Edit'&&step===2)&&<>{fresh&&<><div data-pt-field><Hint name="hospital"/><Lookup kind="hospital" call={call} id="" onPick={r=>{hospital(text(r.id));update('hospital',text(r.name))}}/></div><p>{f.hospital|| (slug?'Linked campus selected':'Select an existing campus')}</p>{field('stage',stages.slice(0,3))}</>}
 <div data-pt-field><h3>Partnership types</h3><Hint name="types"/><input placeholder="Find a type" value={query} onChange={e=>search(e.target.value)}/><div className="pt-bar">{types.filter(x=>x.toLowerCase().includes(query.toLowerCase())).map(x=><button key={x} aria-pressed={selected.includes(x)} onClick={()=>update('types',(selected.includes(x)?selected.filter(y=>x!==y):[...selected,x]).join(','))}>{x}</button>)}</div></div><div className="pt-grid">{selected.includes('Custom')&&field('custom')}{field('scope')}{!fresh&&select('organization',orgs)}{field('notes')}</div></>}
 {tab==='Lifecycle'&&<div className="pt-grid">{field('stage',stages.filter(x=>x!==p.stage&&x!=='Active'&&can(x==='Suspended'?'suspend':x==='Terminated'?'terminate':'edit')))}{fields(['effective','reason','reference'])}</div>}
 {tab==='Renewals'&&<div className="pt-grid">{!['Active','Suspended','Expired'].includes(text(p.stage))&&fields(['starts','expires'])}{fields(['renewal','warning','renewalRequirements'])}</div>}
 {op==='assign'&&<><p>Choose in order. The first manager is primary. Click an assignment to remove it.</p>{list.map((r,i)=><button key={text(r.id)} onClick={()=>{mark(true);assign(list.filter(x=>x!==r))}}>{i+1}. {text(r.name)} ×</button>)}<Lookup kind={kind} call={call} id={id} onPick={r=>{if(!list.some(x=>x.id===r.id)){mark(true);assign([...list,r])}}}/>{field('reason')}</>}
 {['communicate','negotiate'].includes(op)&&<div className="pt-grid">{field('kind',op==='communicate'?['Call','Meeting','Email','WhatsApp','Follow-up']:['Initial proposal','Counteroffer','Revision','Internal review','Rejected','Agreed in principle'])}{field('responsible',managers.map(x=>text(x.name)))}{field('representative',reps.map(x=>text(x.name)))}{fields(['summary','response','review','reason','reference','follow_up'])}{can('financial')&&select('versionRef',versions.map(v=>({id:v.revision,name:'V'+v.version+' · '+v.model+' · '+v.scope+' · '+v.state})))}</div>}

 {op==='commercial'&&<>{!chosen&&select('commercial',legacy)}<CommercialForm f={f} hospital={text(p.hospital)} organization={text(orgs.find(x=>x.id===details.organization)?.name)} change={values=>{clear();mark(true);set({...f,...values})}}/></>}
 {tab==='Review'&&chosen&&<><VersionTitle row={chosen}/><p>Clearance records a review, not execution. Awaiting execution requires agreement and all three clearances.</p><div className="pt-grid">{field('state',chosen.state==='Agreed'?['Agreed','Awaiting execution','Rejected']:['Agreed','Rejected'])}{fields(['legal','ethics','taxReview','reviewNote'])}</div><TermsSummary row={chosen} compare/></>}
 {tab==='Preview'&&chosen&&<><section className="pt-box"><VersionTitle row={chosen}/><p>Illustrative only — not revenue, an invoice, a payable or a settlement. Enter the eligible base after exclusions. No currency conversion.</p>
 <div className="pt-grid"><label>Eligible amount *<input type="number" step="any" min="0" value={f.amount||''} onChange={e=>update('amount',e.target.value)}/><Hint name="amount"/></label>{field('currency')}</div>
 <button className="pt-primary" onClick={()=>submit()}>Calculate illustration</button> <button onClick={()=>jump(8)}>Choose another version</button></section>
 {lines.length>0&&<section aria-live="polite"><div className="pt-total">Final illustrative amount<strong>{lines[lines.length-1].replace(/\B(?=(\d{3})+(?!\d))/g,',')}</strong></div>{lines.slice(0,-1).map((v,i)=><div key={i} className="pt-diff">{v}</div>)}<p>Half-up rounding. Withholding, discretionary adjustments and text conditions are not automatically applied.</p></section>}
 <details><summary>Detailed commercial terms</summary><TermsSummary row={chosen}/></details></>}
 </fieldset></Issues.Provider>}</article></div>
 <footer><span role="status">{busy?(tab==='Preview'?'Calculating…':'Saving…'):dirty?'Unsaved changes':''}</span>
 <button disabled={busy} onClick={()=>{if(leave())close()}}>Close</button>
 {!fresh&&prev&&<button disabled={busy} onClick={()=>jump(prev)}>Previous</button>}
 {!fresh&&step!==11&&<button disabled={busy} onClick={()=>jump(11)}>Final review</button>}
 {editing&&(fresh||data)&&<>{op==='commercial'&&<button disabled={busy} onClick={()=>submit(false,true)}>Save draft</button>}<button disabled={busy} onClick={()=>submit()}>Save</button>{next&&<button className="pt-gold" disabled={busy} onClick={()=>submit(true)}>Save & continue</button>}</>}
 {!fresh&&next&&!dirty&&<button className="pt-primary" disabled={busy} onClick={()=>jump(next)}>Continue without changes</button>}
 </footer></dialog>;
}

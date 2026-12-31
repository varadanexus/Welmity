'use client';
import {useEffect,useRef,useState} from 'react';
import {agreementTypes,methods,phases,relationships,transitions} from '../../lib/admin/agreements';
import {canRead,type CommandActor} from './command-navigation';
import {useOutreachTransfer} from './outreach-transfer';
import {changed,useSnapshotRead} from './use-safe-refresh';
import {FileActions,Uploader} from './confidential-transfer';
import './execution.css';
import {compose,paper,paperStyle} from '../../lib/admin/agreement-paper';

type Row=Record<string,any>;
type Props={actor:CommandActor;page:string;request:(path?:string,body?:Record<string,unknown>,signal?:AbortSignal)=>Promise<unknown>;denied:()=>void};
type Call=(b:Row)=>Promise<Row>;
const sections=['General information','Contracting parties','Scope & obligations','Commercial terms','Legal clauses','Supporting documents','Authorized signatories','Final review','Signing & execution','Activation & renewal'];
const blank=()=>({agreement_type:agreementTypes[0],relationship:'Original',signatories:[{}],phase:'Draft',method:methods[0],order:'Sequential'});
const opts=(values:string[])=>values.map(x=><option key={x}>{x}</option>);
const pageName='hospital-agreements';
function useList(call:Call,body:Row|null,refresh=false):Row{
 const [result,set]=useState<Row>({}),key=JSON.stringify(body);
 useSnapshotRead(()=>{if(!body)return;let active=true;call(body).then(data=>{if(active)set({...data,key})}).catch(e=>{if(active)set({error:e.message,key})});return ()=>{active=false}},[key],pageName,refresh);
 return result.key===key?result:{loading:!!body};
}
function Slice({call,body,render}:{call:Call;body:Row;render:(r:Row)=>React.ReactNode}){
 const [offset,move]=useState(0),result=useList(call,{...body,offset});
 return <div>{result.loading?'Retrieving…':result.error||(!result.rows?.length?'No matching records.':result.rows.map((r:Row,i:number)=><article key={i}>{render(r)}</article>))}{!!(offset||result.more)&&<div className="ag-line"><button disabled={!offset} onClick={()=>move(offset-25)}>Previous page</button><button disabled={!result.more} onClick={()=>move(offset+25)}>Next page</button></div>}</div>;
}
function Preview({body}:{body:string}){
 return <article dangerouslySetInnerHTML={{__html:paper(body)}}/>;
}
function printCopy(body:string){
 const w=window.open('','_blank');if(!w)return alert('Allow a print window to save PDF.');w.opener=null;w.document.title='WELMITY agreement';
 const style=w.document.createElement('style');style.textContent=paperStyle;w.document.head.append(style);w.document.body.innerHTML=body;w.print();
}
export default function ExecutionDesk({page,actor,request,denied}:Props){
 const can=(k:string,m=page)=>actor.is_owner||actor.permissions.includes(m+'.'+k),doc=(k:string)=>can(k,'hospital-documents');
 const pending=useRef(new Map<string,Promise<Row>>()),dialog=useRef<HTMLDialogElement>(null),busy=useRef(false),handoff=useOutreachTransfer(actor);
 const [filter,filterBy]=useState<Row>({offset:0}),[term,search]=useState(''),[epoch,bump]=useState(0),[form,set]=useState<Row>({}),[step,jump]=useState(0),[dirty,mark]=useState(false),[working,lock]=useState(false),[uploading,upload]=useState(false),[error,note]=useState(''),[template,edit]=useState<Row>({}),[proof,record]=useState<Row>({}),[title,name]=useState(''),[synthetic,confirmSynthetic]=useState(false),[fileEpoch,refreshFiles]=useState(0),[blocked,block]=useState(false);
 const call:Call=body=>{
  const key=JSON.stringify(body),prior=pending.current.get(key);if(prior)return prior;
  const job=request('',{action:page,...body},AbortSignal.timeout(25000)).then(x=>x as Row).catch(e=>{if(e.status===401||e.status===403){block(true);set({});denied()}throw e}).finally(()=>pending.current.delete(key));pending.current.set(key,job);return job;
 };
 const list=useList(call,blocked?null:{op:'register-view',...filter,epoch},!form.phase),m=list.metrics;
 const f=form,id=f.id,editable=['Draft','Under preparation'].includes(f.phase)&&can(id?'edit':'create'),people:Row[]=f.signatories||[],reps:Row[]=f.representatives||[],files=can('documents')&&doc('read');
 const patch=(v:Row)=>{mark(true);set(old=>({...old,...v}))};
 const [role,chooseRole]=useState(''),[lifecycle,setLifecycle]=useState('');
 const [draftRole,setDraftRole]=useState('Supporting document');
 const show=(v:Row,n=0)=>{set(v);jump(n);mark(false);if(!id||v.id!==id){record({});edit({});name('');confirmSynthetic(false);chooseRole('');setLifecycle('');refreshFiles(0)}note('');if(!dialog.current?.open)dialog.current?.showModal()};
 const unsaved=dirty||!!(f.phase&&(title||lifecycle||(!f.proof&&Object.keys(proof).length)));
 const close=()=>{if(working||uploading||unsaved&&!confirm('Discard unsaved changes?'))return;dialog.current?.close();set({});note('')};
 useEffect(()=>{if(!unsaved)return;const warn=(e:BeforeUnloadEvent)=>e.preventDefault();window.addEventListener('beforeunload',warn);return ()=>window.removeEventListener('beforeunload',warn)},[unsaved]);
 async function run(fn:()=>Promise<void>){if(busy.current||uploading)return;busy.current=true;lock(true);note('');try{await fn()}catch(e){note((e as Error).message)}finally{busy.current=false;lock(false)}}
 async function load(key:string,n:number){const {item}=await call({op:'workspace',id:key});show({...blank(),...item,...item.packet,method:item.packet?.method||methods[0]},n)}
 const revision=f.revision;
 function act(op:string,extra:Row={},n=step){void run(async()=>{
  const result=await call({op,id,revision,...extra});bump(x=>x+1);changed(page);if(op==='activate-partner')changed('hospital-partnerships');
  await load(result.item?.id||id,n);
 })}
 function save(n=step){
  if(!f.partnership)return note('Choose a hospital partnership first.');
  const data=Object.fromEntries('partnership relationship parent commercial agreement_type custom legal_entity counterparty_entity scope obligations effective expires renewal notice method order clauses signatories'.split(' ').map(k=>[k,f[k]]));
  act('save',{...data,preparing:n>step||f.phase==='Under preparation'},n);
 }
 const field=(k:string,label:string,type:string|string[]='text')=>{const props={value:f[k]??'',onChange:(e:{target:{value:string}})=>patch({[k]:e.target.value})};return <label>{label}{Array.isArray(type)?<select {...props}>{opts(type)}</select>:type==='long'?<textarea rows={6} {...props}/>:<input type={type} {...props}/>}</label>};
 const apply=(v:Row)=>filterBy({...filter,...v,offset:v.offset??0});
 const evidence=(f.replies||[]).filter((r:Row)=>r.state==='Signed');
 const body=f.body||compose(f,f,f.terms||(f.commercial?'Save to load commercial revision '+f.commercial:'No linked commercial revision'));
 const copy=paper(body,people,f.digest,evidence,f.proof);
 const round=['Ready for signing','Awaiting signatures','Partially signed'].includes(f.phase);
 const purpose=round&&step===8?(role||(f.signing==='Electronic'?'Execution evidence':'Signed agreement')):draftRole;
 const done=[f.agreement_type,f.legal_entity&&f.counterparty_entity,f.scope&&f.obligations,f.commercial_revision||f.commercial,f.clauses,f.proof||fileEpoch,people.every(p=>p.identity&&p.authority),f.frozen,f.execution==='Executed',f.phase==='Active'];
 const supporting=<>{!id?'Save a draft to link files.':!files?'Document permissions required.':<>
  {doc('upload')&&<article><label>Document purpose<select disabled={uploading} value={purpose} onChange={e=>(step===8&&round?chooseRole:setDraftRole)(e.target.value)}>{opts(step===8&&round?['Signed agreement','Execution evidence']:['Draft agreement','Supporting document'])}</select></label><label>Document title<input disabled={uploading} value={title} onChange={e=>name(e.target.value)}/></label>
  {f.provenance!=='genuine'&&<label><input type="checkbox" checked={synthetic} onChange={e=>confirmSynthetic(e.target.checked)}/> Synthetic data only</label>}
  <Uploader key={fileEpoch} body={{op:'upload',agreement:id,agreement_revision:revision,frozen:f.frozen,purpose,title,category:'Agreement',classification:'Confidential',synthetic}} ready={!!title.trim()&&(f.provenance==='genuine'||synthetic)} working={upload} denied={denied} done={()=>{refreshFiles(x=>x+1);changed('hospital-documents')}}/></article>}
  {proof.file&&<p>Selected evidence · {proof.reference} V{proof.version} · {proof.sha256}</p>}
  <Slice key={fileEpoch} call={call} body={{op:'files',id,fileEpoch}} render={r=><><b>{r.reference} · {r.title} V{r.version} · {r.purpose||'Registered file'} {r.frozen&&`· frozen R${r.frozen}`}</b><small>{r.filename} · {r.sha256}</small><FileActions id={r.id} revision={r.revision} row={r} can={doc} request={b=>call({...b,action:'hospital-documents'})}/>{step===8&&r.eligible&&doc('download')&&can('execute')&&<button onClick={()=>record({...proof,file:r.id,version:r.version,reference:r.reference,sha256:r.sha256})}>{proof.file===r.id&&proof.version===r.version?'Selected':'Use as execution evidence'}</button>}</>}/></>}</>;
 if(blocked)return <p>Access changed. Reopen this workspace.</p>;
 return <section className="ag-desk ex" data-welmity-editing={unsaved}>
 <style>{paperStyle}</style>
 <header><small>HOSPITALS / CONTRACTS</small><h1>Agreement Management</h1><p>Prepare, execute and monitor your agreements.</p><div className="ag-line">{can('create')&&<button onClick={()=>show(blank())}>＋ New agreement</button>}{can('templates')&&<button onClick={()=>show({...blank(),library:true},4)}>Template library</button>}</div></header>
 {m&&<div className="ex-metrics">{Object.entries({'All agreements':m.total,'Pending signatures':(m.counts?.['Awaiting signatures']||0)+(m.counts?.['Partially signed']||0),Expirations:m.upcoming,Renewals:m.due}).map(([k,v])=><button key={k} onClick={()=>apply({state:k==='All agreements'?'':k})}>{k}<strong>{String(v)}</strong></button>)}</div>}
 <small>Expirations · next 60 days / Renewals · due or within 30 days</small>
 <form className="ex-filters" onSubmit={e=>{e.preventDefault();apply({term})}}><input aria-label="Search agreements" placeholder="Hospital, reference, partnership…" value={term} onChange={e=>search(e.target.value)}/><select aria-label="Status" value={filter.state||''} onChange={e=>apply({state:e.target.value})}><option value="">All statuses</option>{phases.map(x=><option key={x} value={x}>{x} · {m?.counts?.[x]||0}</option>)}{opts(['Expirations','Renewals','Pending signatures'])}</select><select aria-label="Type" onChange={e=>apply({type:e.target.value})}><option value="">All types</option>{opts(agreementTypes)}</select><select aria-label="Sort" onChange={e=>apply({sort:e.target.value})}>{opts(['Newest','Oldest','Hospital','Expiry'])}</select><button>Search</button></form>
 {!f.phase&&error&&<p role="alert">{error}</p>}{list.loading?'Retrieving register…':list.error||(!list.rows?.length?'No matching agreements.':list.rows.map((r:Row)=><article className="ex-row" key={r.id}><button disabled={working} onClick={()=>run(()=>load(r.id,0))}>{r.reference} · R{r.revision}</button><div><b>{r.hospital}</b><small>{r.partner} · {r.provenance}</small>{r.agreement_type}</div><strong>{r.phase}</strong><small>Expires {r.expires||'—'}<br/>Renew {r.renewal||'—'}</small></article>))}
 <div className="ag-line"><button disabled={!filter.offset} onClick={()=>apply({offset:filter.offset-25})}>Previous</button> Page {1+filter.offset/25} <button disabled={!list.more} onClick={()=>apply({offset:filter.offset+25})}>Next</button></div>
 <dialog ref={dialog} aria-label="Agreement preparation" onCancel={e=>{e.preventDefault();close()}}>{f.phase&&<>
 <header><button style={{float:'right'}} onClick={close}>Close</button><small>{f.reference||'WELMITY'} · {f.phase} {revision&&`· R${revision}`}</small><h2>{f.library?'Template library':sections[step]}</h2></header>
 <div className="ex-content"><nav>{!f.library&&sections.map((s,i)=><button key={s} disabled={working||uploading} aria-current={step===i?'step':undefined} onClick={()=>jump(i)}>{done[i]?'✓':i+1} · {s}</button>)}</nav>
 <div className="ex-main" key={step}><fieldset disabled={working}>
 {step===0&&<><fieldset disabled={!editable}><div className="ag-grid">{field('agreement_type','Agreement type',agreementTypes)}{f.agreement_type==='Custom agreement'&&field('custom','Custom title')}{field('effective','Effective','date')}{field('expires','Expires','date')}{field('renewal','Renewal reminder','date')}{field('notice','Notice days','number')}</div></fieldset>
 <p>{f.hospital} · {f.partner} · {f.provenance}</p>
 {!id?<><b>Choose partnership · linkage is fixed on first save</b><Slice call={call} body={{op:'parties'}} render={r=><button onClick={()=>run(async()=>{const x=await call({op:'party-info',partnership:r.id});patch({...x.item,partnership:r.id,parent:'',commercial:'',signatories:[{}]})})}>{r.name} · PT-{r.id} · {r.provenance}</button>}/>{field('relationship','Relationship',relationships)}
 {f.partnership&&f.relationship!=='Original'&&<Slice key={f.partnership} call={call} body={{op:'parents',partnership:f.partnership}} render={r=><button onClick={()=>patch({parent:r.id})}>{r.id===f.parent?'✓ ':''}{r.reference}</button>}/>}
 {f.partnership&&can('commercial')&&<label>Commercial revision · optional, select before saving<select value={f.commercial||''} onChange={e=>patch({commercial:e.target.value})}><option value="">None</option>{(f.versions||[]).map((r:Row)=><option key={r.revision} value={r.revision}>R{r.revision} · {r.model} · {r.state}</option>)}</select></label>}</>:<><p>{f.relationship} {f.parent&&`· Parent #${f.parent}`}</p>{can('history')&&<details><summary>Revision history</summary><Slice call={call} body={{op:'history',id}} render={r=><>{r.happened} · R{r.revision} · {r.action} · {r.employee||'Employee restricted'} · {r.designation}</>}/><Slice call={call} body={{op:'journal',id}} render={r=><>R{r.revision} · {r.phase} · {r.reason}<code>{r.digest}</code></>}/></details>}</>}
 </>}
 {step===1&&<><b>{f.hospital} · {f.branch_name} / {f.partner}</b><p>Managers: {(f.managers||[]).map((x:Row)=>x.name).join(', ')||'No visible assignments'}</p><p>Representatives: {reps.map(x=>x.name).join(', ')}</p><fieldset disabled={!editable}>{field('legal_entity','WELMITY contracting company')}{field('counterparty_entity','Counterparty legal name')}{(f.orgs||[]).map((x:Row)=><button key={x.id} onClick={()=>patch({counterparty_entity:x.name})}>{x.kind} · {x.name}</button>)}</fieldset></>}
 {step===2&&<fieldset disabled={!editable}>{field('scope','Agreement scope','long')}{field('obligations','Obligations and deliverables','long')}</fieldset>}
 {step===3&&<><p>Linked commercial event: {f.commercial_revision||f.commercial||'None'} · select on General before first save. Use a linked amendment to change it.</p>{(f.versions||[]).map((x:Row)=><article key={x.revision}>R{x.revision} · V{x.version} · {x.state} · {x.model} · {x.scope}</article>)}<small>Private negotiation notes are not copied. Inspect the exact included terms after freezing and before sending.</small></>}
 {step===4&&<><p>Use # for headings and **bold** for emphasis. Markup is retained in the exact signing text.</p><code>{'{{company}} {{hospital}} {{branch}} {{counterparty}} {{commercial}} {{effective}} {{expires}} {{signatories}}'}</code>
 {!f.library&&<fieldset disabled={!editable}>{field('clauses','Clauses and conditions','long')}<Preview body={f.clauses||''}/></fieldset>}
 {can('templates')&&<><h3>Reusable templates · do not include private terms</h3>{f.library&&<><label>Title<input value={template.title||''} onChange={e=>{edit({...template,title:e.target.value});mark(true)}}/></label><textarea rows={9} value={template.body||''} onChange={e=>{edit({...template,body:e.target.value});mark(true)}}/><Preview body={template.body||''}/><button onClick={()=>run(async()=>{await call({op:'template',...template});edit({});mark(false);bump(x=>x+1)})}>{template.series?'Publish next version':'Create template'}</button></>}
 <Slice call={call} body={{op:'library',epoch}} render={r=><><b>{r.title} · V{r.version}</b><details><summary>Preview</summary><Preview body={r.body}/></details>{f.library?<><button onClick={()=>{if(!dirty||confirm('Replace unsaved changes?')){edit(r);mark(false)}}}>Edit</button><button onClick={()=>{if(!dirty||confirm('Replace unsaved changes?')){edit({title:r.title+' copy',body:r.body});mark(true)}}}>Duplicate</button></>:editable&&<button onClick={()=>patch({clauses:[f.clauses,r.body].filter(Boolean).join('\n')})}>Insert</button>}</>}/></>}
 </>}
 {step===5&&supporting}
 {step===6&&<fieldset disabled={!editable}>{field('method','Signing method',methods)}{field('order','Signing order',['Sequential','Parallel'])}<p>Electronic acceptance requires individually assigned email representatives. External signatures are not verified by EMS.</p>
 {people.map((p,i)=>{const update=(v:Row)=>patch({signatories:people.map((x,j)=>j===i?{...x,...v}:x)});return <article key={i}><b>Signer {i+1}</b><select value={p.contact||''} onChange={e=>update({contact:e.target.value,identity:reps.find(r=>r.id===e.target.value)?.name||''})}><option value="">Manual entry</option>{reps.map(r=><option key={r.id} value={r.id}>{r.name} · {r.method} {r.permission}</option>)}</select><label>Full name<input readOnly={!!p.contact} value={p.identity||''} onChange={e=>update({identity:e.target.value})}/></label><label>Authority / capacity<input value={p.authority||''} onChange={e=>update({authority:e.target.value})}/></label><button disabled={people.length===1} onClick={()=>patch({signatories:people.filter((_,j)=>j!==i)})}>Remove</button></article>})}<button disabled={people.length>=12} onClick={()=>patch({signatories:[...people,{}]})}>Add signatory</button></fieldset>}
 {step===7&&<><p>{f.frozen?'Frozen revision '+f.frozen:'Working preview · save changes before freezing.'}</p><div dangerouslySetInnerHTML={{__html:copy}}/><button onClick={()=>printCopy(copy)}>Print / save PDF</button>{id&&editable&&<button disabled={dirty} onClick={()=>confirm('Freeze this revision? Changes will require a new linked agreement.')&&act('freeze',{reviewed:body})}>Freeze for signing</button>}</>}
 {step===8&&<><p>{f.signing} · {f.phase} · {f.order}</p><code>{f.digest}</code>{f.frozen&&<><button onClick={()=>printCopy(copy)}>Print / save agreement with evidence</button><button onClick={()=>run(()=>load(id,step))}>Refresh decisions</button></>}
 {f.phase==='Ready for signing'&&can('invite')&&<button onClick={()=>confirm('I reviewed the frozen text and authorize this signing round.')&&act('transition',{next:'Awaiting signatures'})}>Begin signing</button>}
 {['Awaiting signatures','Partially signed'].includes(f.phase)&&<><p>Electronic acceptance is not certified digital signing or statutory eSign. Save the accepted text and evidence as PDF, or upload a manually or externally signed PDF, before confirmation.</p>
 {people.map((p,i)=>{const r=f.replies?.find((x:Row)=>x.slot===i);return <article key={i}><b>{p.identity} · {p.authority}</b>{f.signing==='Electronic'?<><p>{r?.state||'Not invited'} · {r?.decided||r?.expires}</p>{can('invite')&&r?.state!=='Signed'&&<><button onClick={()=>confirm(`Confirm consent and authority to email ${p.identity} a live invitation? A prior invitation will be revoked.`)&&act('invite',{slot:i,authorized:true})}>{r?'Resend / remind':'Email invitation'}</button>{r?.state==='Pending'&&<button onClick={()=>act('revoke',{slot:i})}>Revoke</button>}</>}</>:<label>Date signed<input type="date" value={proof.dates?.[i]||''} onChange={e=>record({...proof,dates:people.map((_,n)=>i===n?e.target.value:proof.dates?.[n]||'')})}/></label>}</article>})}
 {supporting}{can('execute')&&<><label>Execution evidence / external provider and provenance<textarea value={proof.reason||''} onChange={e=>record({...proof,reason:e.target.value})}/></label><button disabled={!proof.file||uploading} onClick={()=>confirm('I verified the signed file, authority, dates and correspondence with this exact frozen agreement.')&&act('transition',{...proof,next:'Executed',confirmed:true},9)}>Confirm execution</button></>}</>}
 {f.proof&&<div dangerouslySetInnerHTML={{__html:copy}}/>}</>}
 {step===9&&<><b>{f.phase} · {f.stage}</b><p>Effective {f.effective} · expires {f.expires||'open'} · renewal reminder {f.renewal||'—'} · notice {f.notice||0} days</p>
 {id&&<><label>Reason / reference<textarea value={lifecycle} onChange={e=>setLifecycle(e.target.value)}/></label>
 {(transitions[f.phase]||[]).filter(x=>!['Awaiting signatures','Executed'].includes(x)&&can(x==='Active'?'activate':x==='Superseded'?'renew':'terminate')).map(x=><button disabled={dirty} key={x} onClick={()=>confirm(`Change agreement to ${x}?`)&&act('transition',{next:x,reason:lifecycle})}>{x}</button>)}
 {can('create')&&['Renewal','Amendment'].filter(x=>x!=='Renewal'||can('renew')).map(x=><button key={x} disabled={dirty} onClick={()=>show({...blank(),relationship:x,parent:id,partnership:f.partnership,partner:f.partner,hospital:f.hospital,versions:f.versions,provenance:f.provenance})}>New {x}</button>)}
 {can('activate')&&f.phase==='Active'&&f.provenance==='genuine'&&f.stage==='Agreement execution pending'&&<button onClick={()=>confirm('Activate this genuine partnership against the current agreement and reviewed terms?')&&act('activate-partner',{partner_revision:f.partner_revision})}>Activate partnership</button>}
 {f.provenance==='genuine'&&can('invite')&&<><h3>Authorized communications</h3><p>Check consent and purpose. No confidential content is prefilled. Send only through the authorized workspace.</p>{reps.filter(r=>r.permission==='coordination').map(r=><div key={r.id}>{r.name} {r.method==='email'&&r.email&&canRead(actor,'email-compose')&&<button disabled={dirty} onClick={()=>handoff('email-compose',{to:r.email,subject:'WELMITY · Agreement update',content:f.execution==='Executed'?'Your agreement has been executed. Please contact your relationship manager for the authorized copy.':'Please review your individual signing invitation or contact your relationship manager.'})}>Zoho notification</button>}{r.method==='whatsapp'&&r.phone&&canRead(actor,'whatsapp-inbox')&&<button disabled={dirty} onClick={()=>handoff('whatsapp-inbox',{phone:r.phone})}>WhatsApp reminder workspace</button>}</div>)}</>}
 </>}</>}
 </fieldset></div></div>
 <footer>{error&&<p role="alert">{error}</p>}<div className="ag-line">{working?'Saving / retrieving…':dirty?'Unsaved changes':f.reference||'New'}{!f.library&&<><button disabled={!step||working||uploading} onClick={()=>jump(step-1)}>Previous</button>{editable&&<button disabled={working||uploading} onClick={()=>save()}>Save draft</button>}{step<9&&<button className="ag-primary" disabled={working||uploading} onClick={()=>editable&&(dirty||!id)?save(step+1):jump(step+1)}>{editable&&(dirty||!id)?'Save & continue':'Continue'}</button>}</>}</div></footer>
 </>}</dialog></section>;
}
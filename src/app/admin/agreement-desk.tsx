'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {agreementTypes,classifications,relationships,fileCategories} from '../../lib/admin/agreements';
import {FileActions,Uploader} from './confidential-transfer';
import {canRead,type CommandActor} from './command-navigation';
import {changed,useSnapshotRead} from './use-safe-refresh';
import './agreement-desk.css';
import ExecutionDesk from './execution-desk';

type Row=Record<string,unknown>;
type Result={rows?:Row[];item?:Row;more?:boolean;currentRevision?:number;data?:string;filename?:string;mime?:string};
type Props={page:string;actor:CommandActor;request:(path?:string,body?:Row,signal?:AbortSignal)=>Promise<unknown>;denied:()=>void};
type Call=(body:Row)=>Promise<Result>;
const str=(v:unknown)=>String(v??'');
const emptyFilters={term:'',level:'',state:''};
const actions:Record<string,string>={register:'Fingerprint registered',fingerprint:'Fingerprint version added',protect:'Retention and hold settings',archive:'Archived',create:'Draft created',edit:'Draft revised',review:'Review recorded'};
function Details({modal,close,children}:{modal:boolean;close:()=>void;children:ReactNode}){
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=dialog.current;if(!el)return;el.showModal();return ()=>el.close()},[modal]);
 return modal?<dialog ref={dialog} className="ag-details" aria-label="Document details" onCancel={e=>{e.preventDefault();close()}}>
  <button onClick={close}>Close details</button>{children}</dialog>:<>{children}</>;
}
function Timeline({row:r,docs,children}:{row:Row;docs:boolean;children?:ReactNode}){
 const when=new Date(str(r.happened)).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'});
 return <article className="ag-event"><small>{when} IST · {r.revision?`Revision ${r.revision}`:`File V${r.version}`}</small>
  <h3>{actions[str(r.action)]||label(str(r.action))}</h3>
  <p>{str(r.employee)||'Employee details unavailable'}{r.designation?` · ${r.designation}`:''}</p>
  {r.revision?docs?<><p>{r.held==='true'?'Legal hold active':'No hold'} · Retain through {str(r.retention)||'—'}</p>
   {r.version?<div><b>{r.filename?`Verified upload · ${r.filename}`:'Declared fingerprint'} · V{str(r.version)}</b><code>{str(r.sha256)}</code>{children}</div>:null}</>:<p>{str(r.preparation)} · {str(r.review)}</p>:null}
 </article>;
}
const ref=(v:unknown)=>'WLM-PT-'+str(v).padStart(6,'0');
const names:Record<string,string>={legal_entity:'Our legal entity',counterparty_entity:'Counterparty legal entity',effective:'Effective date',expires:'Expires',renewal:'Renewal reminder',retain_until:'Retain through',sha256:'Declared SHA-256 · 64 hexadecimal characters',agreement_type:'Agreement type',commercial_revision:'Commercial event revision',identity:'Name / identity reference',authority:'Authority / capacity'};
const label=(k:string)=>names[k]||k.replaceAll('_',' ').replace(/^./,s=>s.toUpperCase());
function useRows(call:Call,body:Row|null,page:string,refresh=true){
 const key=JSON.stringify(body),[state,set]=useState<{key:string;data?:Result;error?:string}>();
 useSnapshotRead(()=>{
  if(!body)return;
  let alive=true;
  void call(body).then(data=>{if(alive)set({key,data})}).catch(e=>{if(alive)set({key,error:e.message})});
  return ()=>{alive=false};
 },[key],page,refresh&&!!body);
 const current=state?.key===key?state:undefined;
 return {data:current?.data,status:!body?null:current?.error?<p role="alert">{current.error}</p>:!current?.data?<p role="status">Retrieving records…</p>:null};
}
function Pager({offset,move,more}:{offset:number;move:(v:number)=>void;more?:boolean}){
 return offset||more?<div className="ag-line"><button disabled={!offset} onClick={()=>move(offset-25)}>Previous</button>Page {1+offset/25}<button disabled={!more} onClick={()=>move(offset+25)}>Next</button></div>:null;
}
function Picker({call,page,op,pt,pick,value,title}:{call:Call;page:string;op:string;pt?:string;pick:(id:string,r?:Row)=>void;value:string;title:string}){
 const [offset,move]=useState(0),{data,status}=useRows(call,{op,partnership:pt,offset},page,false);
 return <div><label>{title}<select value={value} onChange={e=>pick(e.target.value,data?.rows?.find(r=>str(r.id)===e.target.value))}><option value="">Choose…</option>{data?.rows?.map(r=><option key={str(r.id)} value={str(r.id)}>{op==='versions'?`Revision ${r.id} · V${r.version} · ${r.model} · ${r.state}`:`${r.reference||ref(r.id)} · ${r.name||''} ${r.provenance}${r.revision?' · R'+r.revision:''}`}</option>)}</select></label>{status}{data&&!data.rows?.length&&<small>No available records.</small>}<Pager offset={offset} move={n=>{pick('');move(n)}} more={data?.more}/></div>;
}
export default function AgreementDesk(props:Props){
 return props.page==='hospital-agreements'?<ExecutionDesk {...props}/>:<DocumentDesk {...props}/>;
}
function DocumentDesk({page,actor,request,denied}:Props){
 const docs=page==='hospital-documents',can=(k:string)=>actor.is_owner||actor.permissions.includes(page+'.'+k);
 const [id,open]=useState(''),[mode,show]=useState(''),[offset,move]=useState(0),[epoch,bump]=useState(0),[busy,lock]=useState(false),[blocked,block]=useState(false);
 const [form,set]=useState<Row>({}),[people,sign]=useState<Row[]>([]),[error,note]=useState(''),[notice,say]=useState('');
 const pending=useRef(new Map<string,Promise<Result>>()),saving=useRef(false);
 const [protection,setProtection]=useState<{held:boolean;until:string}|null>(null);
 const shorter=!!protection&&str(form.retain_until)<protection.until;
 const unchanged=!!protection&&str(form.retain_until)===protection.until&&form.legal_hold===protection.held;
 const call:Call=body=>{
  const key=JSON.stringify(body),prior=pending.current.get(key);if(prior)return prior;
  const job=request('',{...body,action:page},AbortSignal.timeout(20000)).then(x=>x as Result).catch(e=>{
   if([401,403].includes(e.status)){block(true);set({});setProtection(null);sign([]);pending.current.clear();denied()}
   throw e;
  }).finally(()=>{if(pending.current.get(key)===job)pending.current.delete(key)});
  pending.current.set(key,job);return job;
 };
 const [filters,filterBy]=useState(emptyFilters),[term,search]=useState('');
 const [sending,send]=useState(false);
 const editing=!!mode&&!['history','activity'].includes(mode),register=docs&&!mode&&!id;
 const uploading=docs&&['upload','agreement-file','replace'].includes(mode),linked=mode==='agreement-file',synthetic=form.provenance==='synthetic';
 const {data,status}=useRows(call,blocked||editing?null:{op:mode|| (id?'detail':'list'),id,offset,epoch,...(register?filters:{})},page,!busy);
 if(blocked)return <p role="alert">Access changed. Reopen this workspace.</p>;
 const item=data?.item,pt=str(form.partnership);
 function go(key='',next='',row:Row={}){
  open(key);show(next);move(0);note('');say('');
  set({agreement_type:agreementTypes[0],relationship:'Original',preparation:'Draft',classification:'Confidential',...row});
  setProtection(next==='protect'?{held:row.legal_hold===true,until:str(row.retain_until)}:null);
  sign((row.signatories as Row[]|undefined)||[{}]);
 }
 function change(k:string,v:unknown){set({...form,[k]:v})}
 function field(k:string,choices?:string[],type='text'){
  return <label key={k}>{label(k)}{choices?<select value={str(form[k])} onChange={e=>change(k,e.target.value)}>{choices.map(x=><option key={x}>{x}</option>)}</select>:k==='scope'?<textarea maxLength={1200} value={str(form[k])} onChange={e=>change(k,e.target.value)}/>:<input type={type} maxLength={k==='sha256'?64:160} value={str(form[k])} onChange={e=>change(k,e.target.value)}/>}</label>;
 }
 async function save(op:string,source:Row){
  if(saving.current)return;
  if(op==='archive'&&!confirm('Archive this record permanently? History is retained.'))return;
  if(op==='protect'&&source.legal_hold&&!protection?.held&&!confirm('Apply an irreversible legal hold?'))return;
  saving.current=true;lock(true);note('');say('');
  try{
   const result=await call({...source,id,op,signatories:people});
   if(!result.item?.id||!result.item.revision||op==='edit'&&(
    result.item.id!==id||result.item.reference!==source.reference||result.item.revision!==Number(source.revision)+1
   ))throw Error('Invalid save receipt');
   go(str(result.item.id));bump(n=>n+1);say(`${result.item.reference} · revision ${result.item.revision} saved`);changed(page);
  }catch(e){
   const cause=e as Error&{status?:number};
   note(cause.status&&cause.status<500?cause.message:'Save not confirmed. Check the register and history before retrying.');
  }
  finally{saving.current=false;lock(false)}
 }
 const high=can('highly-restricted'),create=docs?can('manage')&&canRead(actor,'hospital-agreements'):can('create')&&canRead(actor,'hospital-partnerships');
 const heading=docs?'Confidential Documents':'Agreement Management';
 return <section className="ag-desk" data-welmity-editing={editing||busy}>
  <header><small>HOSPITAL MANAGEMENT / 04</small><h1>{heading}</h1><p>{docs?'Verified uploads and declared fingerprints are separate. Holds and retention protect EMS operations only. Direct Drive access is managed by the Owner.':'Drafts only. No signing, execution, publication or partnership activation.'}</p></header>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{status}
  <fieldset disabled={busy}>
   <div className="ag-line">{(id||mode)&&<button onClick={()=>{if(!editing||confirm('Discard this edit?'))go(mode?id:'')}}>{editing?'Cancel':mode?'Back to record':'Register'}</button>}
   {register&&can('upload')&&<><button className="ag-primary" onClick={()=>go('','agreement-file',{category:'Agreement'})}>Upload Agreement</button><button className="ag-primary" onClick={()=>go('','upload',{category:'Other'})}>Upload Confidential Document</button></>}
   {!id&&!mode&&create&&<button className={docs?'':'ag-primary'} onClick={()=>go('',docs?'register':'create')}>{docs?'Declare fingerprint only':'New agreement'}</button>}
   {!editing&&<button onClick={()=>bump(n=>n+1)}>Refresh</button>}</div>
   {register&&<><div className="ag-grid ag-summary">
    <div>On this page<strong>{data?.rows?.length??'—'}</strong></div><div>Legal holds · page<strong>{data?.rows?.filter(r=>r.legal_hold).length??'—'}</strong></div>
    <div>Archived · page<strong>{data?.rows?.filter(r=>r.archived).length??'—'}</strong></div></div>
    <div className="ag-line ag-filters"><label>Reference, title or category<input type="search" maxLength={100} placeholder="WLM-DOC-…" value={term} onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();filterBy({...filters,term:term.trim()});move(0)}}}/></label>
     <label>Classification<select value={filters.level} onChange={e=>{filterBy({...filters,level:e.target.value});move(0)}}><option value="">All classifications</option>{classifications.filter(v=>high||v!=='Highly restricted').map(v=><option key={v}>{v}</option>)}</select></label>
     <label>Status<select value={filters.state} onChange={e=>{filterBy({...filters,state:e.target.value});move(0)}}><option value="">All statuses</option><option value="uploaded">Verified uploads</option><option value="declared">Declared only</option><option value="active">Registered without hold</option><option value="held">Legal hold</option><option value="archived">Archived</option></select></label>
     <button onClick={()=>{filterBy({...filters,term:term.trim()});move(0)}}>Search</button><button onClick={()=>{search('');filterBy(emptyFilters);move(0)}}>Reset</button></div></>}
   {!editing&&data?.rows&&<>{!data.rows.length&&<p>No matching records.</p>}{data.rows.map((r,index)=>mode==='history'||mode==='activity'?<Timeline key={str(r.revision)||`${r.happened}-${index}`} row={r} docs={docs}>{r.filename?<FileActions id={id} revision={data.currentRevision} row={r} can={can} request={call}/>:null}</Timeline>:<article key={str(r.id)} className="ag-line"><button onClick={()=>go(str(r.id))}>{str(r.reference)}</button>{str(r.provenance)}{docs?<><strong>{str(r.title)}</strong><span>{str(r.hospital_ref)}</span><b className={'ag-level '+(r.uploaded?'ag-file':'ag-declared')}>{r.uploaded?'Verified upload':'Declared only'}</b><b className="ag-level">{str(r.classification)}</b><span>{r.archived?'Archived':r.legal_hold?'Legal hold active':'Registered'}</span><span>Retain through {str(r.retain_until)||'—'}</span></>:`${r.agreement_type} · ${r.preparation} · ${r.review}`}</article>)}<Pager offset={offset} move={move} more={data.more}/></>}
   {item&&<Details modal={docs} close={()=>{if(!busy)go()}}><article><h2>{str(item.reference)}</h2>{docs&&<p>{item.uploaded?'Verified at upload · SHA-256 checked on retrieval':'Declared fingerprint only · No verified file in custody'}</p>}<div className="ag-grid">{Object.entries(item).filter(([k])=>!['id','reference','signatories','uploaded'].includes(k)).map(([k,v])=><div key={k}><small>{k==='sha256'&&item.uploaded?'Verified SHA-256':label(k)}</small><div>{k==='partnership'?ref(v):typeof v==='boolean'?(v?'Yes':'No'):str(v)||'—'}</div></div>)}</div>
    {item.uploaded?<FileActions key={str(item.version)} id={id} revision={item.revision} row={item} can={can} request={call}/>:null}
    {(item.signatories as Row[]|undefined)?.map(p=><p key={str(p.order)}>{str(p.order)} · {str(p.identity)} — {str(p.authority)}</p>)}
    <div className="ag-line">{can('history')&&<button onClick={()=>go(id,'history')}>History</button>}
    {!docs&&can('edit')&&<button onClick={()=>go(id,'edit',item)}>Revise draft</button>}
    {!docs&&can('review')&&item.preparation==='Prepared'&&['Reviewed','Returned'].map(review=><button key={review} onClick={()=>save('review',{revision:item.revision,review})}>{review}</button>)}
    {item.uploaded&&can('history')?<button onClick={()=>go(id,'activity')}>File access log</button>:null}
    {docs&&!item.archived&&<>{can('manage')&&<button onClick={()=>go(id,'protect',item)}>Retention & hold</button>}{!item.legal_hold&&can('replace')&&<button onClick={()=>go(id,item.uploaded?'replace':'fingerprint',{revision:item.revision,provenance:item.provenance,reference:item.reference})}>{item.uploaded?'Upload new version':'New digest version'}</button>}{!item.legal_hold&&can('archive')&&<button onClick={()=>save('archive',{revision:item.revision})}>Archive</button>}</>}</div>{docs&&error&&<p role="alert">{error}</p>}{docs&&notice&&<p role="status">{notice}</p>}</article></Details>}
   {uploading&&<Details modal close={()=>{if(!sending)go(id)}}><article><h2>{linked?'Upload Agreement':id?`New version · ${form.reference}`:'Upload Confidential Document'}</h2>
    <fieldset disabled={sending}>{!id&&<><div className="ag-grid">
     {linked?<Picker call={call} page={page} op="file-agreements" title="Agreement and current revision" value={str(form.agreement)} pick={(agreement,r)=>set({...form,agreement,agreement_revision:r?.revision,provenance:r?.provenance,synthetic:false})}/>:<>
      <Picker call={call} page={page} op="file-sites" title="Hospital" value={str(form.hospital)} pick={(hospital,r)=>set({...form,hospital,partnership:'',provenance:r?.provenance,synthetic:false})}/>
      {!!form.hospital&&<Picker key={str(form.hospital)} call={call} page={page} op="file-partners" pt={str(form.hospital)} title="Partnership (optional)" value={pt} pick={v=>change('partnership',v)}/>}</>}
     {field('title')}{field('category',fileCategories)}{field('classification',classifications.filter(v=>high||v!=='Highly restricted'))}
     {can('manage')&&field('retain_until',undefined,'date')}</div>
     <label>Description<textarea maxLength={1200} value={str(form.description)} onChange={e=>change('description',e.target.value)}/></label>
     {can('manage')&&<label><input type="checkbox" checked={!!form.legal_hold} onChange={e=>change('legal_hold',e.target.checked)}/> Apply legal hold · cannot be released in EMS</label>}</>}
     {synthetic&&<label><input type="checkbox" checked={!!form.synthetic} onChange={e=>change('synthetic',e.target.checked)}/> This file contains synthetic data only. Never attach genuine files to synthetic records.</label>}
    </fieldset><p>Stored in the designated Drive repository. Authorized Drive members can access files directly. EMS holds do not prevent Drive deletion.</p>
    <Uploader body={{...form,id,op:id?'replace':'upload'}} ready={!sending&&(!synthetic||!!form.synthetic)&&!!(id||str(form.title).trim()&&(linked?form.agreement:form.hospital))} working={send} denied={()=>{block(true);set({});sign([]);pending.current.clear();denied()}} done={r=>{go(str(r.id));bump(n=>n+1);say(`${r.reference} · revision ${r.revision} verified`);changed(page)}}/>
   </article></Details>}
   {editing&&!uploading&&<article><h2>{label(mode)}</h2>
    {mode==='create'&&<div className="ag-grid"><Picker call={call} page={page} op="parties" title="Hospital partnership" value={pt} pick={partnership=>set({...form,partnership,commercial:'',parent:''})}/>
    {pt&&(actor.is_owner||actor.permissions.includes('hospital-partnerships.financial'))&&<Picker key={pt} call={call} page={page} op="versions" title="Commercial version (optional)" pt={pt} value={str(form.commercial)} pick={v=>change('commercial',v)}/>}
    {field('relationship',relationships)}{pt&&form.relationship!=='Original'&&<Picker key={'parent'+pt} call={call} page={page} op="parents" pt={pt} title="Related agreement" value={str(form.parent)} pick={v=>change('parent',v)}/>}</div>}
    {!docs&&<><p>Use proposed signatories in signing order. Dates are optional. Editing resets review.</p><div className="ag-grid">{field('agreement_type',agreementTypes)}{field('preparation',['Draft','Prepared'])}{field('legal_entity')}{field('counterparty_entity')}{field('scope')}{['effective','expires','renewal'].map(k=>field(k,undefined,'date'))}</div>
    {people.map((p,i)=><div className="ag-line" key={i}><b>{i+1}</b>{['identity','authority'].map(k=><label key={k}>{label(k)}<input value={str(p[k])} maxLength={160} onChange={e=>sign(people.map((x,n)=>n===i?{...x,[k]:e.target.value}:x))}/></label>)}<button disabled={people.length===1} onClick={()=>sign(people.filter((_,n)=>i!==n))}>Remove</button></div>)}<button disabled={people.length>=12} onClick={()=>sign([...people,{}])}>Add signatory</button></>}
    {mode==='register'&&<div className="ag-grid"><Picker call={call} page={page} op="parents" title="Agreement" value={str(form.agreement)} pick={v=>change('agreement',v)}/>{field('classification',classifications.filter(v=>high||v!=='Highly restricted'))}</div>}
    {['register','fingerprint'].includes(mode)&&field('sha256')}
    {['register','protect'].includes(mode)&&<>{field('retain_until',undefined,'date')}<label><input type="checkbox" disabled={protection?.held} checked={!!form.legal_hold} onChange={e=>change('legal_hold',e.target.checked)}/> Legal hold</label>
     <p>{protection?.held?'This legal hold is active. You can extend retention but cannot release the hold through this workspace.':'Once saved, a legal hold cannot be released through this workspace.'}</p>
     {shorter&&<p role="alert">Retention cannot be shortened or cleared.</p>}</>}
    <div className="ag-line"><button className="ag-primary" disabled={busy||shorter||unchanged} onClick={()=>save(mode,form)}>{busy?'Saving…':'Save'}</button></div>
   </article>}
  </fieldset>
 </section>;
}
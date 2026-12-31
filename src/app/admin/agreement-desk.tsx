'use client';
import {useRef,useState} from 'react';
import {agreementTypes,classifications,relationships} from '../../lib/admin/agreements';
import {canRead,type CommandActor} from './command-navigation';
import {changed,useSnapshotRead} from './use-safe-refresh';
import './agreement-desk.css';

type Row=Record<string,unknown>;
type Result={rows?:Row[];item?:Row;more?:boolean};
type Props={page:string;actor:CommandActor;request:(path?:string,body?:Row,signal?:AbortSignal)=>Promise<unknown>;denied:()=>void};
type Call=(body:Row)=>Promise<Result>;
const str=(v:unknown)=>String(v??'');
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
function Picker({call,page,op,pt,pick,value,title}:{call:Call;page:string;op:string;pt?:string;pick:(id:string)=>void;value:string;title:string}){
 const [offset,move]=useState(0),{data,status}=useRows(call,{op,partnership:pt,offset},page,false);
 return <div><label>{title}<select value={value} onChange={e=>pick(e.target.value)}><option value="">Choose…</option>{data?.rows?.map(r=><option key={str(r.id)} value={str(r.id)}>{op==='versions'?`Revision ${r.id} · V${r.version} · ${r.model} · ${r.state}`:`${r.reference||ref(r.id)} · ${r.name||''} ${r.provenance}`}</option>)}</select></label>{status}{data&&!data.rows?.length&&<small>No available records.</small>}<Pager offset={offset} move={n=>{pick('');move(n)}} more={data?.more}/></div>;
}
export default function AgreementDesk({page,actor,request,denied}:Props){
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
 const editing=!!mode&&mode!=='history';
 const {data,status}=useRows(call,blocked||editing?null:{op:mode|| (id?'detail':'list'),id,offset,epoch},page,!busy);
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
  <header><small>HOSPITAL MANAGEMENT / 04</small><h1>{heading}</h1><p>{docs?'Metadata only. A declared digest is not verified file custody. Upload, replacement, preview and download are locked. No classification publishes a file.':'Drafts only. No signing, execution, publication or partnership activation.'}</p></header>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{status}
  <fieldset disabled={busy}>
   <div className="ag-line">{(id||mode)&&<button onClick={()=>{if(!editing||confirm('Discard this edit?'))go(mode?id:'')}}>{editing?'Cancel':mode?'Back to record':'Register'}</button>}
   {!id&&!mode&&create&&<button className="ag-primary" onClick={()=>go('',docs?'register':'create')}>{docs?'Register fingerprint':'New agreement'}</button>}
   {!editing&&<button onClick={()=>bump(n=>n+1)}>Refresh</button>}</div>
   {!editing&&data?.rows&&<>{!data.rows.length&&<p>No matching records.</p>}{data.rows.map(r=>mode==='history'?<article key={str(r.revision)}><b>Revision {str(r.revision)} · {str(r.action)}</b><p>{str(r.happened)} · Actor {str(r.actor)}</p><p>{docs?`Hold: ${r.held} · Retain through ${r.retention||'—'} ${r.sha256?'· SHA-256 '+r.sha256:''}`:`${r.preparation} · ${r.review}`}</p></article>:<article key={str(r.id)}><button onClick={()=>go(str(r.id))}>{str(r.reference)}</button> · {str(r.provenance)} · {docs?`${r.classification} · ${r.archived?'Archived':r.legal_hold?'On hold':'Registered'}`:`${r.agreement_type} · ${r.preparation} · ${r.review}`}</article>)}<Pager offset={offset} move={move} more={data.more}/></>}
   {item&&<article><h2>{str(item.reference)}</h2><div className="ag-grid">{Object.entries(item).filter(([k])=>!['id','reference','signatories'].includes(k)).map(([k,v])=><div key={k}><small>{label(k)}</small><div>{k==='partnership'?ref(v):str(v)||'—'}</div></div>)}</div>
    {(item.signatories as Row[]|undefined)?.map(p=><p key={str(p.order)}>{str(p.order)} · {str(p.identity)} — {str(p.authority)}</p>)}
    <div className="ag-line">{can('history')&&<button onClick={()=>go(id,'history')}>History</button>}
    {!docs&&can('edit')&&<button onClick={()=>go(id,'edit',item)}>Revise draft</button>}
    {!docs&&can('review')&&item.preparation==='Prepared'&&['Reviewed','Returned'].map(review=><button key={review} onClick={()=>save('review',{revision:item.revision,review})}>{review}</button>)}
    {docs&&!item.archived&&<>{can('manage')&&<button onClick={()=>go(id,'protect',item)}>Retention & hold</button>}{!item.legal_hold&&can('replace')&&<button onClick={()=>go(id,'fingerprint',{revision:item.revision})}>New digest version</button>}{!item.legal_hold&&can('archive')&&<button onClick={()=>save('archive',{revision:item.revision})}>Archive</button>}</>}</div></article>}
   {editing&&<article><h2>{label(mode)}</h2>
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
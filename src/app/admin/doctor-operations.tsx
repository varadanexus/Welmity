'use client';
import {useEffect,useRef,useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {clinicalFields,clinicalPages,operations,right,appointments,qualifications,weekdays,modes,exception,experience,exceptionTypes} from '../../lib/admin/clinical-fields';
import {specialities} from '../../lib/specialities';
import DoctorSpecialties from './doctor-specialties';
import {reconcile} from '../../lib/admin/doctor-specialties';
import {useRegisterActions} from './register-authority';
import {RegisterRow,SelectionTools,useSelectionMode} from './responsive-register';
import {changed,useResumeRead} from './use-safe-refresh';
import RecordModal from './record-modal';
import {FileActions} from './confidential-transfer';
import {uploadFile} from './file-transfer';
import './doctor-desk.css';
import './doctor-operations.css';

type Row=Record<string,any>;
function scheduleChoice(row?:Row){
 if(!row?.id||!Number.isSafeInteger(row.version)||!row.hospital||!row.first_day)return undefined;
 const name=[row.hospital,row.branch,row.department,row.designation,row.upcoming?'Upcoming':'',`${row.first_day} – ${row.last_day||'Open ended'}`].filter(Boolean).join(' · ');
 return {...row,id:String(row.id),version:Number(row.version),name};
}
type Request=(path:string,body:Row,signal?:AbortSignal)=>Promise<Row>;
type Call=(body:Row)=>Promise<Row>;
const titles:Record<string,string>={city:'Location',primary:'Record',status:'Status',updated:'Last updated',version:'Doctor revision'};
function Pages({page,turn,more}:{page:number;turn:(v:number)=>void;more:boolean}){
 return <div className="dr-tools"><button disabled={!page} onClick={()=>turn(page-1)}>Previous</button> Page {page+1} <button disabled={!more} onClick={()=>turn(page+1)}>Next</button></div>;
}
function useRead(call:Call,body:Row){
 const [result,set]=useState<{key:string;data:Row}>(),[error,warn]=useState(''),[revision,bump]=useState(0);
 const key=JSON.stringify(body),latest=useRef(call);latest.current=call;
 useEffect(()=>{let live=true;warn('');const t=setTimeout(()=>{
  void latest.current(JSON.parse(key)).then(data=>{if(live)set({key,data})},e=>{if(live){if([401,403].includes(e.status))set(undefined);warn(e.message||'Unable to load records.')}});
 },body.search?260:0);return()=>{live=false;clearTimeout(t)}},[key,revision]);
 const data=result?.key===key?result.data:undefined,reload=()=>bump(v=>v+1);
 return {data,reload,status:error?<p role="alert">{error} <button onClick={reload}>Retry</button></p>:!data?<p role="status">Loading…</p>:null};
}
function Picker({op,call,choose}:{op:string;call:Call;choose:(x:Row)=>void}){
 const [search,find]=useState(''),[page,turn]=useState(0),{data,status}=useRead(call,{op,search,page});
 return <div className="co-picker"><input type="search" aria-label={'Search '+op} placeholder={'Search '+op} value={search} onChange={e=>{find(e.target.value);turn(0)}}/>{status}
 {data&&<>{!data.rows.length&&<p>No eligible matches.</p>}{data.rows.map((x:Row)=><button key={x.slug||x.id} onClick={()=>choose(x)}>{x.name} {x.reference}</button>)}<Pages page={page} turn={turn} more={data.more}/></>}</div>;
}
export default function DoctorOperations({page,request}:{page:string;request:Request}){
 const params=useSearchParams(),can=useRegisterActions(page),[site,branch]=useState(params?.get('site')||'');
 const [query,set]=useState({search:params?.get('doctor')||'',filter:'',sort:'updated',page:0}),[record,open]=useState<Row>(),[select,pick]=useState(false),[notice,say]=useState('');
 const inflight=useRef(new Map<string,Promise<Row>>()),cache=useRef(new Map<string,{until:number;data:Row}>()),generation=useRef(0);
 function clear(){generation.current++;inflight.current.clear();cache.current.clear()}
 const call:Call=async body=>{
  const key=JSON.stringify(body),n=generation.current,hit=cache.current.get(key);
  if(body.op==='commit'){clear();return request('',{action:'doctor-operations',area:page,...body})}
  if(page==='doctor-schedules'&&(body.op==='open'||body.op==='appointments')||page==='doctor-affiliations'&&body.op==='open'){
   try{return await request('',{action:'doctor-operations',area:page,...body})}
   catch(e){if([401,403].includes((e as Row).status)){clear();open(undefined)}throw e}
  }
  if(hit&&hit.until>Date.now())return hit.data;
  const prior=inflight.current.get(key);if(prior)return prior;
  const job=request('',{action:'doctor-operations',area:page,...body});inflight.current.set(key,job);
  try{const data=await job;if(body.op==='list'&&generation.current===n){if(cache.current.size>=6)cache.current.clear();cache.current.set(key,{until:Date.now()+8000,data})}return data}
  catch(e){if([401,403].includes((e as Row).status)){clear();open(undefined)}throw e}
  finally{if(inflight.current.get(key)===job)inflight.current.delete(key)}
 };
 const {data,status,reload}=useRead(call,{op:'list',site,...query});
 const refresh=()=>{clear();reload()};useResumeRead(refresh,!record&&!select,page);
 const [selected,choose]=useState<string[]>([]),[only,focus]=useState(false),[visible,columns]=useState(Object.keys(titles));
 const reset=()=>{choose([]);focus(false)},mode=useSelectionMode(reset);
 const change=(patch:Row)=>{reset();set({...query,page:0,...patch})};
 const rows:Row[]=data?.rows??[],first=rows[0],credentials=page==='doctor-credentials',expertise=page==='doctor-expertise',aff=page==='doctor-affiliations';
 return <section className="dr-desk co"><header><small>WELMITY / DOCTOR MANAGEMENT</small><h1>{clinicalPages[page]}</h1>
 <p>{credentials?'Review each credential separately. Identity, professional approval and network eligibility are independent.':expertise?'Saved declarations require an explicit evidence review.':aff?'One doctor, multiple branches. EMS evidence does not create a portal identity.':'Internal recurring configurations only. No appointment inventory, bookings or payments.'}</p></header>
 {first&&<div className="dr-tools"><b>{first.total} matching rows</b>{aff&&<><span>{first.records} affiliations</span><span>{first.confirmed} confirmed</span><span>{first.pending} pending or proposed</span></>}</div>}
 <div className="dr-tools"><input type="search" aria-label="Find doctor or record" placeholder="Doctor, reference, branch…" value={query.search} onChange={e=>change({search:e.target.value})}/>
 <input aria-label="Exact status" placeholder="Exact status" value={query.filter} onChange={e=>change({filter:e.target.value})}/><select aria-label="Order" value={query.sort} onChange={e=>change({sort:e.target.value})}><option value="updated">Recently updated</option><option value="name">Doctor name</option></select>
 {site&&<button onClick={()=>{branch('');change({})}}>Branch: {data?.branch||'Selected branch'} ×</button>}{!expertise&&can('create')&&<button onClick={()=>pick(!select)}>{select?'Cancel':credentials?'Add credential':aff?'Propose affiliation':'Add weekly window'}</button>}</div>
 {select&&<Picker op="doctors" call={call} choose={x=>{open({slug:x.slug,site});pick(false)}}/>}
 {notice&&<p role="status">{notice}</p>}{status}{data&&!rows.length&&<p>No matching records.</p>}
 <details><summary>Visible fields</summary><div className="dr-tools">{Object.entries(titles).map(([k,label])=><label key={k}><input type="checkbox" checked={visible.includes(k)} onChange={e=>columns(e.target.checked?[...visible,k]:visible.filter(v=>v!==k))}/>{label}</label>)}</div></details>
 <SelectionTools mode={mode} count={selected.length} limit={25} page={!!rows.length&&rows.every(r=>selected.includes(r.id||r.slug))} onPage={v=>{focus(false);choose(v?rows.map(r=>r.id||r.slug):[])}}><button onClick={()=>focus(!only)}>{only?'Show page':'Review selected'}</button></SelectionTools>
 <div className="er-list" role="list" aria-label={clinicalPages[page]}>{rows.filter(r=>!only||!selected.length||selected.includes(r.id||r.slug)).map(r=><RegisterRow key={r.id||r.slug} name={r.name} reference={r.reference} kind="doctor" open={()=>open(r)}
 choice={mode.active?{checked:selected.includes(r.id||r.slug),change:v=>choose(v?[...selected,r.id||r.slug]:selected.filter(x=>x!==(r.id||r.slug)))}:undefined}
 columns={visible} label={k=>titles[k]} render={k=>k==='primary'?r.description||'No record yet':k==='updated'?new Date(r.updated).toLocaleString():r[k]||'—'} alerts={r.warning&&<span>{r.warning}</span>}
 actions={credentials&&r.id&&(can('identity')||can('professional'))?<button onClick={()=>open({slug:r.slug,review:true})}>Professional review</button>:undefined}/>)}</div>
 <Pages page={query.page} turn={page=>change({page})} more={data?.more}/>
 {record&&<Panel page={page} record={record} request={request} call={body=>call({...body,slug:record.slug,id:record.id,site:record.site})} close={()=>open(undefined)} saved={()=>{open(undefined);say('Saved · decision history updated.');refresh();changed('doctors')}}/>}</section>;
}
type Props={page:string;record:Row;call:Call;request:Request;close:()=>void;saved:()=>void};
function Panel(props:Props){
 const {data,status}=useRead(props.call,{op:'open'});
 return data?<Editor {...props} data={data}/>:<RecordModal title={props.record.name||'Doctor operations'} eyebrow={clinicalPages[props.page]} busy={false} write={false} close={props.close} saveLabel="">{status}</RecordModal>;
}
function History({call,area}:{call:Call;area:string}){
 const [page,turn]=useState(0),{data,status}=useRead(call,{op:'history',page});
 return <section><h3>Decision history</h3>{status}{data&&<>{!data.rows.length&&'No decisions recorded.'}{data.rows.map((x:Row,i:number)=><details key={x.created_at+i}>
  <summary>{operations[area][x.operation]||'Review'} · Revision {x.version} · {x.reviewer} · {new Date(x.created_at).toLocaleString()}</summary>
  {x.details?<><p>Reason: {x.details.reason}</p><p>Source: {x.details.source} {x.details.evidence&&`· Evidence version ${x.details.evidence}`}</p>
   {x.details.changes.length?<table className="co-history"><thead><tr><th>Field</th><th>Previous</th><th>New</th></tr></thead><tbody>{x.details.changes.map((c:Row)=><tr key={c.field}><th scope="row">{c.field}</th><td>{c.previous}</td><td>{c.next}</td></tr>)}</tbody></table>:<p>No field changes are available to display.</p>}</>:'Restricted review details'}
 </details>)}<Pages page={page} turn={turn} more={data.more}/></>}</section>;
}
const options:Record<string,string[]>={category:qualifications,type:appointments,principal:['No','Yes'],day:weekdays,mode:modes};
function Evidence({call,request,record,data,choose}:{call:Call;request:Request;record:Row;data:Row;choose:(id:string)=>void}){
 const [page,turn]=useState(0),result=useRead(call,{op:'files',page});
 return <article><b>Private custody · immutable versions</b>{result.status}
 {result.data?.rows.map((x:Row)=><div className="dr-tools" key={x.id}><button onClick={()=>choose(x.id)}>Link #{x.id} · {x.filename} · v{x.version}</button>{x.classification}
 <FileActions id={x.id} revision={data.version} row={x} can={k=>k==='download'&&data.download} request={body=>request('',{...body,action:'doctor-files',slug:record.slug})}/></div>)}
 <Pages page={page} turn={turn} more={result.data?.more}/></article>;
}
function Editor({page,call,request,record,close,saved,data}:Props&{data:Row}){
 const can=useRegisterActions(page),[input,set]=useState<Row>(data.input),[periods,replace]=useState<Row[]>(data.periods),[selector,show]=useState('');
 const [source,from]=useState(''),[reason,note]=useState(''),[evidence,link]=useState(''),[busy,wait]=useState(false),[error,warn]=useState(''),[history,expand]=useState(false),[custody,list]=useState(false);
 const [file,pick]=useState<File>(),[uploadRevision,bump]=useState(0),transfer=useRef<AbortController|null>(null);
 const [classifyTest,classify]=useState(false),practice=data.provenance==='synthetic';
 const [selected,selectLink]=useState(()=>scheduleChoice(data.selected));
 const [siteNames,setSiteNames]=useState<Record<string,string>>(data.siteNames??{});
 const siteLabel=(key:string)=>key?siteNames[key]||'Hospital or branch unavailable':'Not chosen';
 const [pickerRevision,reloadPicker]=useState(0);
 const edited=classifyTest||selected?.id!==data.selected?.id||selected?.version!==data.selected?.version||JSON.stringify(input)!==JSON.stringify(data.input)||JSON.stringify(periods)!==JSON.stringify(data.periods);
 const dirty=!!(edited||file||reason||source||evidence);
 useEffect(()=>()=>transfer.current?.abort(),[]);
 useEffect(()=>{if(!dirty)return;const block=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',block);return()=>window.removeEventListener('beforeunload',block)},[dirty]);
 const expertise=page==='doctor-expertise',aff=page==='doctor-affiliations',calendar=page==='doctor-schedules',credential=page==='doctor-credentials';
 const existing=!!record.id||expertise,edit=!record.review&&can(existing?'edit':'create');
 const labels=practice&&calendar?{...clinicalFields[page],affiliation:'TEST affiliation'}:clinicalFields[page],repeat:Record<string,string>=calendar?exception:experience;
 const actions=Object.entries(operations[page]).filter(([k])=>{
  if(!can(right(k,existing)))return false;
  if(practice&&(!data.practiceSite||existing&&data.state!=='TEST'||!['save',aff?'terminate':'archive'].includes(k)))return false;
  if(credential&&['identity','professional','return'].includes(k))return !record.id&&!!data.checklist;
  if(record.review)return false;
  if(k==='save')return edit;
  if(!existing)return false;
  if(aff&&['verify','override','hospital-side','doctor-side'].includes(k))return data.state==='pending'&&!data.sides.some((s:Row)=>s.operation===k);
  return true;
 });
 function reselect(){selectLink(undefined);reloadPicker(n=>n+1);show('affiliation')}
 async function run(job:()=>Promise<void>){if(busy)return;wait(true);warn('');try{await job()}catch(e){
  if(calendar&&(e as Row).status===409&&(e as Error).message.startsWith('Affiliation '))reselect();
  warn((e as Error).message)
 }finally{wait(false)}}
 function commit(decision:string){
  if(calendar&&decision==='save'&&!selected){reselect();return warn('Choose an eligible affiliation before saving.')}
  if(file)return warn('Upload or clear the selected file first.');
  if(edited&&decision!=='save')return warn('Save amendments before making a separate review decision.');
  if(!confirm(classifyTest?`Classify ${data.reference} as synthetic and save its TEST affiliation? This is an audited change, not professional verification.`:`${operations[page][decision]} · ${data.reference}? This creates an attributed revision.`))return;
  const fields=calendar?{...input,affiliation:selected?.id}:expertise?{...input,...reconcile(input).wire}:input;
  void run(async()=>{await call({op:'commit',classifyTest,linkVersion:selected?.version,input:fields,periods,decision,version:data.version,revision:data.revision,stamp:data.stamp,reason,source,evidence,confirm:true});saved()});
 }
 const upload=()=>void run(async()=>{if(!file)return;const ac=new AbortController();transfer.current=ac;
  await uploadFile(file,{action:'doctor-files',op:'upload',slug:record.slug,filename:file.name,classification:'Restricted',category:'Professional evidence',until:'',hold:false},ac.signal);
  pick(undefined);bump(n=>n+1);list(true);
 });
 return <RecordModal title={data.name} eyebrow={`${data.reference} · ${clinicalPages[page]} · v${data.revision||data.version}`} busy={busy} write={false} close={()=>{if(!dirty||confirm('Discard unsaved changes?'))close()}} error={error} saveLabel="">
 <div className="co-editor"><p>{data.provenance} · {data.registration} · {data.verified?'Professional review approved':'Professional review outstanding'} · {data.eligible?'Network eligible':'Not operationally eligible'}</p>
 {data.state&&<strong>Record: {data.state}</strong>}
 {data.checklist&&<article><b>Verification requirements</b>{Object.entries(data.checklist).map(([k,v])=><div key={k}>{v?'✓':'Outstanding ·'} {k}</div>)}<p>Professional approval alone never enables a portal or public listing. Review actual evidence before deciding.</p></article>}
 {data.declared&&<details><summary>Declared at registration · not verified</summary>{Object.entries(data.declared).map(([k,v])=>v?<p key={k}>{k}: {String(v)}</p>:null)}
 {credential&&!record.id&&edit&&<button onClick={()=>set({...input,category:'Degree',qualification:data.declared.qualification||'',institution:data.declared.institution||'',year:data.declared.year||'',issuer:'',reference:'',valid_from:'',expires_on:''})}>Use declared qualification</button>}</details>}
 {data.canClassify&&<article><label><input type="checkbox" checked={classifyTest} onChange={e=>{classify(e.target.checked);set({...input,site:e.target.checked?data.practiceSite:''})}}/> I confirm {data.reference} is synthetic. On save, classify this identity as TEST and link only to {siteLabel(data.practiceSite)}.</label><p>This is not verification. Use only for the Owner-confirmed test identity.</p></article>}
 {(practice||classifyTest)&&<article>TEST · Non-operational. Plan weekly hours within the affiliation dates, including upcoming periods. After changing the affiliation, save its windows again. No confirmation, booking or publication.</article>}
 {aff&&!practice&&!classifyTest&&<article>Hospital side: {data.sides.some((x:Row)=>x.operation==='hospital-side')?'recorded':'outstanding'} · Doctor side: {data.sides.some((x:Row)=>x.operation==='doctor-side')?'recorded':'outstanding'}<p>Use separate reviewers and distinct signed evidence. Amendments reset confirmation. An authorized override requires evidence and justification.</p>
 {!record.id&&edit&&data.proposals.map((x:Row,i:number)=><button key={i} onClick={()=>set({...input,...x,starts_on:x.valid_from})}>Use proposal · {siteLabel(x.site)} · {x.department}</button>)}</article>}
 {expertise&&<p>{data.claims?'Verified claims':'Declared claims'} · Amendments require fresh professional review. Do not infer volumes, results or rankings.</p>}
 {calendar&&<p>One recurring window per record. Add another for split days. Exceptions apply only to this rule. End dates must be within 366 days. Draft or active configuration is not live availability.</p>}
 <datalist id="co-specialties">{specialities.map(x=><option key={x.slug} value={x.name}/>)}</datalist>
 <datalist id="co-zones">{['UTC','Asia/Kolkata','Asia/Dubai','Europe/London','America/New_York','Asia/Singapore'].map(x=><option key={x}>{x}</option>)}</datalist>
 {!record.review&&<fieldset disabled={busy||!edit}>{expertise&&<DoctorSpecialties value={input} change={v=>set({...input,...v})}/>}
 <div className="co-fields">{Object.entries(labels).filter(([k])=>k!=='primary'&&k!=='additional').map(([k,label])=>k==='site'||k==='affiliation'?<div key={k}>{label}<p>{k==='affiliation'?selected?.name||(record.id?'Linked affiliation unavailable':'Not chosen'):siteLabel(input[k])}</p>{!(k==='site'&&record.id)&&<button onClick={()=>show(selector?'':k)}>{selector?'Cancel search':'Choose '+label}</button>}</div>:<Field key={k} k={k} label={label} value={input[k]} change={v=>set({...input,[k]:v})}/>)}</div>
 {selector&&<Picker key={pickerRevision} op={aff?'sites':'appointments'} call={call} choose={x=>{
  if(calendar){const choice=scheduleChoice(x);if(!choice)return warn('Affiliation details unavailable. Refresh the search.');selectLink(choice);warn('')}
  else {setSiteNames(names=>({...names,[x.id]:x.name}));set({...input,[selector]:x.id})}
  show('');
 }}/>}
 {(calendar||expertise)&&<><h3>{calendar?'Holidays, leave and temporary changes':'Professional appointments and experience'}</h3>{periods.map((item,i)=><article key={i}><div className="co-fields">{Object.entries(repeat).map(([k,label])=><Field key={k} k={k} label={label} value={item[k]} choices={k==='type'?exceptionTypes:undefined} change={v=>replace(periods.map((o,j)=>i===j?{...o,[k]:v}:o))}/>)}</div><button onClick={()=>replace(periods.filter((_,j)=>i!==j))}>Remove period</button></article>)}<button disabled={periods.length>=40} onClick={()=>replace([...periods,{}])}>{calendar?'Add exception':'Add experience'}</button></>}
 </fieldset>}
 {data.files&&!calendar&&<><div className="dr-tools"><button onClick={()=>list(!custody)}>{custody?'Close evidence':'Review private evidence'}</button>{evidence&&<button onClick={()=>link('')}>Linked #{evidence} ×</button>}</div>
 {custody&&<><Evidence key={uploadRevision} call={call} request={request} record={record} data={data} choose={link}/>{data.upload&&<fieldset disabled={busy}>Restricted professional evidence · uploaded independently, never auto-verified.<input key={uploadRevision} type="file" onChange={e=>pick(e.target.files?.[0])}/><button disabled={!file} onClick={upload}>Upload evidence</button></fieldset>}</>}</>}
 {actions.length>0&&<fieldset disabled={busy}><div className="co-fields"><Field k="source" label="Source / authority reference" value={source} change={from}/><Field k="reason" label="Reason, findings or correction instructions (10–600 characters)" value={reason} change={note}/></div>
  <div className="dr-tools">{actions.map(([k,label])=><button key={k} className={k==='save'?'co-save':''} onClick={()=>commit(k)}>{(practice||classifyTest)&&k==='save'?'Save TEST '+(aff?'affiliation':'window'):label}</button>)}</div></fieldset>}
 {can('history')&&<button onClick={()=>expand(!history)}>{history?'Hide history':'Decision history'}</button>}{history&&<History call={call} area={page}/>}</div></RecordModal>;
}
function Field({k,label,value,change,choices=options[k]}:{k:string;label:string;value:string;change:(v:string)=>void;choices?:string[]}){
 const type=['starts_on','expires_on','valid_from','issued','renewal','from','until'].includes(k)?'date':['start_time','end_time','start','end'].includes(k)?'time':['warning','duration_minutes','experience_years','specialty_years','year'].includes(k)?'number':'text';
 const props={value:value||'',onChange:(e:{target:{value:string}})=>change(e.target.value)};
 return <label>{label}{choices?<select {...props}><option value="">Choose…</option>{choices.map(o=><option key={o}>{o}</option>)}</select>:['description','notes','clinical_expertise','procedures','reason'].includes(k)?<textarea {...props}/>:<input type={type} list={['specialty','primary','department','specialization'].includes(k)?'co-specialties':k==='zone'?'co-zones':undefined} {...props}/>}</label>;
}
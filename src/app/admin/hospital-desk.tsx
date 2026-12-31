'use client';
import {useSearchParams} from 'next/navigation';
import {useResumeRead,changed} from './use-safe-refresh';
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import ProviderRemoval from './provider-removal';
import PartnerDesk from './partner-desk';
import Link from 'next/link';
import PartnershipSummary from './partnership-summary';
import {canRead,moduleHref,type CommandActor} from './command-navigation';
import {useRegisterActions} from './register-authority';
import {Detail} from './hospital-workspace';
import {Fields,captions,region,pretty,basicErrors} from './hospital-controls';
import {specialities} from '../../lib/specialities';
import {filterOptions,intake,numericFields,optionalRules,provenance,siteFields} from '../../lib/admin/site-fields';
import HospitalMedia,{HospitalImage,DropFiles,useHospitalImages,type Batch} from './hospital-media';
import './hospital-desk.css';
import {Journey,Review,steps,progress,destination} from './hospital-guide';
import './hospital-guide.css';
import {labels as outreachLabels} from '../../lib/admin/outreach-fields';
import {RegisterRow,SelectionTools,useSelectionMode} from './responsive-register';
function Acquisition({site,request}:{site:string;request:Request}){
 const [entry,set]=useState<{id:string;fields:Record<string,string>}>();
 useEffect(()=>{const ac=new AbortController();void request('',{action:'hospital-outreach',op:'handover',site},ac.signal).then(v=>{if(!ac.signal.aborted)set((v as {item?:typeof entry}).item)},()=>set(undefined));return()=>ac.abort()},[site,request]);
 return entry?<details><summary>Outreach handover · WLM-PR-{entry.id} · unverified</summary>{Object.entries(entry.fields).map(([k,v])=><p key={k}><b>{outreachLabels[k]}</b> · {v}</p>)}</details>:null;
}
const Images=createContext<ReturnType<typeof useHospitalImages>|null>(null);
function Logo({row}:{row:Row}){
 const flights=useContext(Images);
 return flights&&row.logo_id?<HospitalImage key={value(row.logo_id)} id={value(row.logo_id)} site={value(row.slug)} alt={value(row.name)} flights={flights}/>:<span className="hd-mark" aria-hidden>{value(row.name).trim().slice(0,2).toUpperCase()||'+'}</span>;
}

type Row=Record<string,unknown>;
type Result={site?:Row;rows?:Row[];more?:boolean;slug?:string}&Row;
type Request=(path?:string,body?:Row,signal?:AbortSignal)=>Promise<unknown>;
type Props={actor:CommandActor;page:string;request:Request;denied:()=>void};
type Call=(input:Row,signal?:AbortSignal)=>Promise<Result>;
const label=(k:string)=>k.replaceAll('_',' ').replace(/^./,s=>s.toUpperCase());
const value=(v:unknown)=>v==null?'':String(v);
const title:Record<string,string>={overview:'Executive Overview',register:'Hospital Register',create:'Registration & Onboarding',reports:'Reports & Analytics',general:'General Information',review:'Final Review & Submission',partnership:'Partnership status',portal:'Portal & Public Profile',media:'Logo, Photos & Documents',onboarding:'Verification',group:'Groups & Branches',legal:'Legal Entities & Ownership',clinical:'Departments & Specialties',capacity:'Infrastructure & Facilities',international:'International Patient Services',contact:'Contacts & Representatives',manager:'Relationship Managers',history:'Audit & Revision History','hospital-credentials':'Accreditations & Licences','hospital-commercial':'Commercial information'};
const metricNames:Record<string,string>={sites:'Operating sites',registered:'Registered hospitals',verified:'Verified profiles',partners:'Active partners',nonpartners:'Verified non-partners',pending:'Pending registrations',incomplete:'Incomplete onboarding',awaiting:'Awaiting verification',managed:'Sites with managers',suspended:'Suspended',countries:'Countries',cities:'Locations',groups:'Hospital groups',branches:'Branches',specialties:'Specialties',assignments:'Manager assignments',due:'Credential renewals due'};
const blank:Row[]=[];
const ReadEpoch=createContext(0);
function useRead(call:Call,args:Row|null){
 const [attempt,retry]=useState(0),epoch=useContext(ReadEpoch),key=JSON.stringify(args),[state,set]=useState<{key:string;data?:Result;error?:string}>({key:''});
 useEffect(()=>{if(!args)return;const c=new AbortController();const timer=setTimeout(()=>{void call(args,c.signal).then(data=>{if(!c.signal.aborted)set({key,data})},e=>{if(!c.signal.aborted)set(old=>old.key===key&&old.data&&![401,403,404].includes(e.status)?old:{key,error:e.message})})},args.q?240:0);return()=>{clearTimeout(timer);c.abort()}},[call,key,epoch,attempt]);
 const active=state.key===key?state:null;
 return {data:active?.data,rows:active?.data?.rows??blank,status:!args?null:active?.error?<p role="alert" className="wa-error">{active.error} <button type="button" onClick={()=>retry(n=>n+1)}>Retry section</button></p>:!active?.data?<p role="status">Loading…</p>:null};
}
function Pages({offset,more,set,size=25}:{offset:number;more?:boolean;set:(x:number)=>void;size?:number}){return <div className="hd-line"><button disabled={!offset} onClick={()=>set(Math.max(0,offset-size))}>← Previous</button><span>Page {offset/size+1}</span><button disabled={!more} onClick={()=>set(offset+size)}>Next →</button></div>}
const recordNames:Record<string,string>={
 file_reserve:'Drive upload destination reserved',file_finish:'File upload completed',file_preview:'File preview requested',file_download:'File download requested',file_remove:'File archived and removed from gallery',
 hospital_draft_saved:'Hospital draft saved',hospital_verified:'Hospital verified',hospital_published:'Hospital published',hospital_unpublished:'Hospital publication withdrawn',site_csv_export:'Hospital exported to CSV',site_import:'Hospital imported from CSV',
 credential_create:'Credential recorded',credential_edit:'Credential details updated',credential_review:'Credential review recorded',
 identity_state:'Registration',site_detail:'Hospital profile',hospital_master:'Hospital details',hospital_credentials:'Accreditation or licence',site_classify:'Record origin reviewed',site_endManager:'Manager assignment ended',site_endLink:'Organization link ended',site_create:'Hospital draft created',site_general:'Basic details saved',site_clinical:'Departments updated',site_capacity:'Facilities updated',site_contact:'Representative linked',site_unlink:'Representative unlinked',site_relationship:'Organization linked',site_manager:'Manager assigned',site_verify:'Hospital verified',site_submit:'Submitted for review',site_rules:'Requirements updated',site_correct:'Returned for correction',site_restore:'Reinstated for review',site_suspend:'Registration suspended',site_hold:'Verification paused',site_release:'Verification resumed',site_international:'International services updated'};
function display(k:string,x:unknown){
 const v=value(x);if(v==='')return '—';
 if(k==='country')return region(v);
 if(k==='specialty')return v.split(',').map(s=>specialities.find(t=>t.slug===s.trim())?.name??s).join(', ');
 if(k==='created_at'||k==='recorded_at')return eventTime(v,null);
 if(typeof x==='boolean')return x?'Yes':'No';
 return ['action','relation_name','role','permission','registration','status','provenance','method','stage'].includes(k)?recordNames[v]??label(v.replace(/^site_/,'')):v.replace(/T00:00:00.000Z$/,'');
}
function eventTime(raw:unknown,zone:unknown){
 const time=new Date(value(raw));
 if(!raw||!Number.isFinite(time.getTime()))return 'Time unavailable';
 const format=(tz:string)=>new Intl.DateTimeFormat('en-IN',{timeZone:tz,day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'}).format(time);
 try{return format(value(zone)||'Asia/Kolkata')}catch{return format('Asia/Kolkata')}
}
function byline(row:Row){
 return row.actor?[row.actor,row.designation].filter(Boolean).join(' · '):'Employee unavailable';
}
type Change={key:string;before:unknown;after:unknown;had:boolean;has:boolean};
type Revision={relation_name:string;revision:number;recorded_at:string;decision?:string;operation?:string;has_previous:boolean;changes:Change[];actor?:string;designation?:string};
function fieldName(path:string){
 const [section,index,k]=path.split('.');
 const title=(key:string)=>captions[key]??({specialty_slugs:'Specialties',verified_version:'Verified version',required_credentials:'Required credentials',onboarding:'Review stage'} as Record<string,string>)[key]??pretty(key);
 return section==='clinical'?'Department '+index+' · '+title(k):index?(section==='capacity'?'Facilities':'International services')+' · '+title(index):title(section);
}
function historyValue(path:string,v:unknown,present:boolean){
 if(!present)return 'Not recorded';
 if(v===null||v==='')return 'Empty';
 const k=path.split('.').at(-1)!;
 if(k==='specialty'||k==='specialty_slugs')return display('specialty',v);
 if(Array.isArray(v))return v.length?v.map(x=>pretty(String(x))).join(', '):'None';
 if(k==='onboarding')return pretty(value(v));
 if(typeof v==='object')return 'Details unavailable';
 return display(k,v);
}
function businessAction(r:Revision){
 const changed=(k:string)=>r.changes.find(x=>x.key===k);
 if(r.operation&&recordNames[r.operation])return recordNames[r.operation];
 if(r.decision&&recordNames['site_'+r.decision])return recordNames['site_'+r.decision];
 if(!r.has_previous)return (recordNames[r.relation_name]??'Hospital')+' · first available record';
 if(changed('provenance'))return 'Classification changed to '+pretty(value(changed('provenance')?.after));
 if(changed('verification_hold'))return changed('verification_hold')?.after?'Verification put on hold':'Verification hold released';
 if(changed('registration'))return 'Registration changed to '+pretty(value(changed('registration')?.after));
 if(changed('status'))return 'Credential status changed to '+pretty(value(changed('status')?.after));
 if(changed('onboarding'))return 'Review stage changed to '+pretty(value(changed('onboarding')?.after));
 if(changed('verified_version'))return changed('verified_version')?.after?'Hospital version verified':'Previous verification cleared';
 if(changed('requirements')||changed('required_credentials'))return 'Registration requirements updated';
 if(changed('specialty_slugs')||r.changes.some(c=>c.key.startsWith('clinical.')))return 'Departments and specialties updated';
 if(r.changes.some(c=>c.key.startsWith('international.')))return 'International services updated';
 if(r.changes.some(c=>c.key.startsWith('capacity.')||['facilities','beds','icu_beds'].includes(c.key)))return 'Capacity and facilities updated';
 if(r.changes.length===1)return fieldName(r.changes[0].key)+' updated';
 return r.changes.length?(recordNames[r.relation_name]??'Hospital')+' updated':'Revision recorded · action unavailable';
}
function History({rows}:{rows:Row[]}){
 if(!rows.length)return <p className="hd-empty">No revisions recorded.</p>;
 return <div className="hd-history">{rows.map(group=>{
  const entries=group.revisions as Revision[],first=entries[0];
  const actions=[...new Set(entries.map(businessAction))];
  return <details key={first.relation_name+first.revision}><summary>
   <strong>{actions[0]}{entries.length>1?' · '+entries.length+' revisions':''}</strong>
   <span>{[...new Set(entries.map(byline))].join(' / ')} · {eventTime(first.recorded_at,group.zone)}</span>
  </summary>
  {entries.map(r=><div key={r.relation_name+r.revision}>
   <h4>{recordNames[r.relation_name]} · Revision {r.revision}</h4>
   {entries.length>1&&<p>{businessAction(r)} · {byline(r)} · {eventTime(r.recorded_at,group.zone)}</p>}
   {r.changes.length?<div className="hd-scroll"><table><thead><tr><th>Field</th><th>Previous</th><th>New</th></tr></thead>
   <tbody>{r.changes.map(c=><tr key={c.key}><td>{fieldName(c.key)}</td><td>{r.has_previous?historyValue(c.key,c.before,c.had):'No previous snapshot'}</td><td>{historyValue(c.key,c.after,c.has)}</td></tr>)}</tbody></table></div>:<p>No field changes are available to display.</p>}
  </div>)}
  </details>
 })}</div>
}
function Table({rows,columns,action}:{rows:Row[];columns:string[];action?:(r:Row)=>ReactNode}){
 return !rows.length?<p className="hd-empty">No records in this view.</p>:<div className="hd-scroll"><table><thead><tr>{action&&<th>Action</th>}{columns.map(k=><th key={k}>{captions[k]??label(k)}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{action&&<td>{action(r)}</td>}{columns.map(k=><td key={k}>{k==='created_at'?eventTime(r[k],r.zone):k==='employee'?byline(r):display(k,r[k])}</td>)}</tr>)}</tbody></table></div>;
}
function Metrics({call,op}:{call:Call;op:string}){const {status,data}=useRead(call,{op});return <>{status}{Object.entries(data??{}).map(([k,v])=><div className="hd-metric" key={k}><strong>{value(v)||'—'}</strong><span>{metricNames[k]??label(k)}</span></div>)}</>}
function Report({call,op,site,open}:{call:Call;op:string;site?:string;open?:(r:Row)=>void}){
 const [offset,set]=useState(0),{status,data,rows}=useRead(call,{op,offset,site});
 return <section><h3>{op==='activity'?'Recent authorized activity':op==='history'?'Revision ledger':'Geographic coverage'}</h3>{status??(op==='history'?<History rows={rows}/>:<Table rows={rows} columns={op==='activity'?['name','action','employee','created_at']:['country','state','city','sites','verified']} action={open?r=><button onClick={()=>open(r)}>Open</button>:undefined}/>)}{(offset>0||data?.more)&&<Pages offset={offset} more={data?.more} set={set}/>}</section>;
}
function csv(data:Row[]){
 const quote=(v:unknown)=>'"'+value(v).replace(/^[\s]*[=+@-]/,s=>"'"+s).replaceAll('"','""')+'"';
 const blob=new Blob(['\uFEFF'+[(data.length?intake:intake.slice(1)).join(','),...data.map(r=>intake.map(k=>quote(r[k])).join(','))].join('\r\n')],{type:'text/csv;charset=utf-8'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='hospital-sites.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function parseCSV(text:string){
 const lines:string[][]=[];let line:string[]=[],s='',quoted=false;
 for(let i=0;i<=text.length;i++){
  const ch=text[i]??'\n';if(ch==='"'){if(quoted&&text[i+1]==='"'){s+='"';i++}else quoted=!quoted}
  else if(!quoted&&(ch===','||ch==='\n')){line.push(s.trim());s='';if(ch==='\n'){if(line.some(Boolean))lines.push(line);line=[]}}
  else s+=ch;
 }
 const columns=lines.shift()??[];
 if(quoted||![intake.join(','),intake.slice(1).join(',')].includes(columns.join(','))||!lines.length||lines.length>25||lines.some(l=>l.length!==columns.length))throw Error('Use the CSV template with 1–25 sites.');
 return lines.map(l=>Object.fromEntries(columns.map((k,i)=>[k,l[i]])));
}
type Save=(body:Row,done?:(data:Result)=>void)=>Promise<void>;
function Register({call,open,save,request,complete,removable}:{request:Request;complete:()=>void;removable?:boolean;call:Call;open:(r:Row)=>void;save:Save}){
 const [q,search]=useState(''),[filters,filter]=useState<Row>({}),[offset,set]=useState(0),[size,limit]=useState(25),[ids,pick]=useState<string[]>([]),[preview,show]=useState<Row[]>([]),[err,note]=useState('');
 const can=useRegisterActions('hospitals'),credentials=useRegisterActions('hospital-credentials');
 const {rows,data,status}=useRead(call,{op:'list',filters,q,offset,size});
 const selected=rows.filter(r=>ids.includes(String(r.slug))).map(r=>({site:r.slug,slug:r.slug,version:r.version,revision:r.revision}));
 const [download,stage]=useState<Row[]>([]);
 const mode=useSelectionMode(()=>{pick([]);stage([])});
 const selectable=can('edit')||can('verify');
 function reset(n=0){set(n);pick([]);stage([])}
 function bulk(op:string){const reason=prompt(`${label(op)} ${selected.length} site(s) · give a reason`);if(reason)void save({op,rows:selected,data:{reason}},()=>pick([]))}
 return <section><div className="hd-line"><input type="search" placeholder="Hospital ID, name, city or branch" aria-label="Search hospitals" value={q} onChange={e=>{search(e.target.value);reset()}}/><select aria-label="Page size" value={size} onChange={e=>{limit(+e.target.value);reset()}}>{[25,40,60].map(n=><option key={n}>{n}</option>)}</select><button onClick={()=>{filter({});search('');reset()}}>Reset filters</button></div>
 <details><summary>Filters & ordering · {Object.values(filters).filter(Boolean).length} selected</summary><div className="hd-grid">{['country','state','city','hospital_type','group','branch_name','manager','specialty',...Object.keys(filterOptions)].filter(k=>k!=='credential'||credentials('read')).map(k=>{
  const props={value:value(filters[k]),onChange:(e:{target:{value:string}})=>{filter({...filters,[k]:e.target.value});reset()}};
  return <label key={k}>{label(k)}{k==='specialty'?<select {...props}><option value="">All specialties</option>{specialities.map(s=><option key={s.slug} value={s.slug}>{s.name}</option>)}</select>:filterOptions[k]?<select {...props}><option value="">Any</option>{filterOptions[k].map(x=><option key={x}>{x}</option>)}</select>:<input {...props} placeholder={k==='country'?'ISO code':''}/>}</label>})}</div></details>
 {can('create')&&<details><summary>CSV intake · preview before import</summary><button onClick={()=>csv([])}>Download template</button> <input type="file" accept=".csv" onChange={async e=>{const file=e.target.files?.[0];show([]);note('');if(!file)return;try{if(file.size>16000)throw Error('Split into smaller files (16 KB maximum).');show((await call({op:'preview',rows:parseCSV(await file.text())})).rows??[])}catch(error){note((error as Error).message)}}}/>{err&&<p role="alert">{err}</p>}{preview.length>0&&<><Table rows={preview} columns={['name','city','candidate','conflict']}/><button disabled={preview.some(r=>r.conflict)} onClick={()=>{if(confirm('I reviewed possible duplicates and confirm these are distinct operating sites.'))void save({op:'import',distinct:true,rows:preview.map(r=>Object.fromEntries(intake.map(k=>[k,r[k]])))},()=>show([]))}}>Import drafts</button></>}</details>}
 {removable&&<div className="hd-line"><ProviderRemoval page="hospitals" keys={selected.map(r=>String(r.slug))} request={request} complete={()=>{reset();show([]);complete()}}/></div>}
 {selectable&&<SelectionTools mode={mode} count={selected.length} page={!!rows.length&&selected.length===rows.length} onPage={on=>{stage([]);pick(on?rows.map(r=>String(r.slug)):[])}}>
 {can('edit')&&<button onClick={()=>bulk('submit')}>Submit</button>}{can('verify')&&<><button onClick={()=>bulk('suspend')}>Suspend</button><button onClick={()=>bulk('restore')}>Reinstate for review</button></>}{['edit','verify','publish','unpublish'].every(can)&&<button onClick={()=>void save({op:'export',rows:selected},d=>stage(d.rows??[]))}>Preview CSV export</button>}</SelectionTools>}
 {download.length>0&&<details open><summary>Export preview · {download.length} sites</summary><Table rows={download} columns={intake}/><button onClick={()=>{csv(download);stage([])}}>Download CSV</button> <button onClick={()=>stage([])}>Cancel</button></details>}
 {status??(rows.length?<div className="er-list" role="list" aria-label="Hospitals">{rows.map(r=><RegisterRow key={String(r.slug)} kind="hospital" name={value(r.name)} reference={value(r.hospital_id)} open={()=>open(r)} logo={!!r.logo_id&&<Logo row={r}/>}
  columns={['branch_name','hospital_type','city','state','country','group_label','registration','verified','partnership','portal','listing','provenance','incomplete','revision']} label={k=>captions[k]??label(k)} render={k=>display(k,r[k])}
  choice={selectable&&mode.active?{checked:ids.includes(String(r.slug)),change:on=>{stage([]);pick(on?[...ids,String(r.slug)]:ids.filter(s=>s!==r.slug))}}:undefined}/>)}</div>:<p className="hd-empty">No records in this view.</p>)}
 <Pages offset={offset} size={size} set={reset} more={data?.more}/></section>;
}
function Picker({call,kind,site,choose,filterKind}:{filterKind?:string;call:Call;kind:string;site?:string;choose:(r:Row)=>void}){
 const [q,search]=useState(''),{rows,status}=useRead(call,{op:'lookup',kind,site,q,filterKind});
 return <div className="hd-line"><input type="search" aria-label={'Search '+kind} placeholder={'Find '+kind} value={q} onChange={e=>search(e.target.value)}/>{status??<select aria-label={'Choose '+kind} value="" onChange={e=>choose(rows[+e.target.value])}><option value="" disabled>{rows.length?'Choose '+kind:'No matches'}</option>{rows.map((r,i)=><option key={i} value={i}>{[r.name,r.organization,r.kind?pretty(value(r.kind)):'',r.country].filter(Boolean).join(' · ')}</option>)}</select>}</div>;
}
type FormProps={call:Call;save:Save;actor:CommandActor;dirty:(v:boolean)=>void};
function Basics(props:{data:Row;set:(v:Row)=>void;errors?:Record<string,string>}){
 return <><p>* Required to save a draft. Complete the address, country and time zone before submission.</p>
 <h3>Hospital details</h3><Fields {...props} required={['name','city','description']} keys={['name','hospital_type','branch_name','website','description']}/>
 <h3>Location & regional settings</h3><Fields {...props} required={['city']} keys={['country','state','city','address','postal_code','zone','currency','jurisdiction']}/></>;
}
function Intake({call,save,actor,dirty,queue,pending,resume}:FormProps&{resume:(site:string)=>void;queue:(files:Batch[])=>void;pending:Batch[]}){
 const can=useRegisterActions('hospitals');
 const [d,set]=useState<Row>({country:'IN',zone:'Asia/Kolkata',currency:'INR'}),[lead,select]=useState<Row>({}),[attempted,attempt]=useState(false),[distinct,confirmSite]=useState(false);
 const errors=basicErrors(d),valid=!Object.keys(errors).length;
 const identity={name:d.name,city:d.city,address:d.address,branch_name:d.branch_name};
 const {rows,status}=useRead(call,value(d.name).trim()&&value(d.city).trim()?{op:'preview',rows:[identity],checkOnly:true,q:'duplicate'}:null);
 const candidate=!!rows[0]?.candidate;
 function submit(files=pending){
  attempt(true);
  if(!valid){document.querySelector<HTMLElement>('.hd-control [aria-invalid=true]')?.focus();return}
  if(rows[0]?.conflict||candidate&&!distinct)return;
  void save({op:'create',data:d,lead:lead.id,leadRevision:lead.revision,distinct:candidate&&distinct,withFiles:files.length>0});
 }
 return <section><h2>Register a hospital</h2><p>Each operating site receives a permanent hospital ID on save.</p>
 {canRead(actor,'leads-hospitals')&&<details><summary>Convert a qualified hospital enquiry</summary><Picker call={call} kind="lead" choose={r=>{select(r);dirty(true)}}/>{!!lead.id&&<button onClick={()=>select({})}>Remove {value(lead.name)}</button>}</details>}
 <Basics data={d} errors={attempted?errors:{}} set={v=>{set(v);if(v.name!==d.name||v.city!==d.city||v.address!==d.address||v.branch_name!==d.branch_name)confirmSite(false);dirty(true)}}/>
 <div aria-live="polite">{status??(rows[0]?.conflict?<p className="hd-note">This operating site already exists. {rows[0].resume?<button onClick={()=>resume(value(rows[0].resume))}>Open existing registration</button>:'Check the branch and address.'}</p>:candidate?<label className="hd-note"><input type="checkbox" checked={distinct} onChange={e=>confirmSite(e.target.checked)}/> A similar name or address exists. I confirm this is a separate operating site.</label>:rows.length?<p>No matching name or address found.</p>:null)}</div>
 {can('file-upload')&&can('file-view')&&<><h3>Hospital files</h3><p>Choosing files saves a valid draft automatically. If information is missing, the files stay here until you save.</p>
 {pending.map((batch,i)=><p key={i}>{batch.category} · {batch.files.map(f=>f.name).join(', ')} <button onClick={()=>queue(pending.filter((_,j)=>i!==j))}>Remove selection</button></p>)}
 <DropFiles onBatch={batch=>{const next=[...pending.filter(b=>b.category!==batch.category),batch];queue(next);dirty(true);submit(next)}}/></>}
 <button hidden id="hd-commit" onClick={()=>submit()}>Save draft</button></section>;
}
const today=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
type Drafts={current:Record<string,Row>};
type Completion={missing:string[];registrationTotal:number;verification:string[];excluded:boolean};
function classification(h:Row){
 return h.provenance==='qa'?'QA':pretty(value(h.provenance));
}
function CompletionSummary({h,compact=false}:{h:Row;compact?:boolean}){
 const c=h.completion as Completion|undefined;
 if(!c)return null;
 const count=c.missing.length,done=c.registrationTotal-count,n=c.verification.length;
 const fields=count===1?'1 missing registration field':count+' missing registration fields';
 const requirements=n===1?'1 outstanding verification requirement':n+' outstanding verification requirements';
 const exclusion=classification(h)+' record · Ineligible for genuine hospital verification and public publication.';
 if(compact)return <><p>{pretty(value(h.registration))} · {fields} · {requirements}</p>
  <p>{c.excluded?exclusion:(h.verified?'Verified':'Awaiting verification')+' · Partnership: '+pretty(value(h.partnership))}</p></>;
 return <div className="hd-check">
  <strong>{pretty(value(h.registration))} · {done} of {c.registrationTotal} registration fields complete</strong>
  <progress max={c.registrationTotal} value={done}/>
  <p>Source: {value(h.registration_source)||'Not recorded'} · Classification: {classification(h)}</p>
  {c.excluded&&<p className="hd-excluded">{exclusion}</p>}
  <b>{fields}</b>{count>0&&<ul>{c.missing.map(k=><li key={k}>{fieldName(k)}</li>)}</ul>}
  <p><b>{requirements}</b></p>
  {n>0&&<ul>{c.verification.map((s,i)=><li key={i}>{s}</li>)}</ul>}
  {!c.excluded&&!n&&!count&&<p>{h.verified?'Current version verified.':'Independent review required.'}</p>}
  {!!h.decision&&<p>Last decision · {value(h.decision).replace(/^([a-z]+):/,(m,op:string)=>(recordNames['site_'+op]??m)+' ·')}</p>}
 </div>
}
function snapshot(h:Row,tab:string){
 return JSON.stringify(tab==='general'?siteFields.general.map(k=>h[k]):tab==='capacity'?[h.value,h.beds,h.icu_beds,h.facilities]:['clinical','international'].includes(tab)?h.value:tab==='onboarding'||tab==='review'?[h.version,h.revision]:null);
}
function SectionForm({call,save,dirty,actor,h,tab,rows,drafts,open,editable}:FormProps&{editable:boolean;drafts:Drafts;open:(r:Row)=>void;h:Row;tab:string;rows:Row[]}){
 const [d,update]=useState<Row>(()=>{
  if(drafts.current[tab])return drafts.current[tab];
  if(tab==='clinical')return {value:h.value??[]};
  if(tab==='capacity')return {...h.value as Row,beds:h.beds,icu_beds:h.icu_beds,facilities:h.facilities};
  if(tab==='international')return h.value as Row??{};
  if(tab==='general')return Object.fromEntries(siteFields.general.map(k=>[k,h[k]]));
  if(tab==='onboarding'||tab==='review')return {provenance:h.provenance,credentials:(h.required_credentials as string[]??[]).join(', '),...Object.fromEntries((h.requirements as string[]??[]).map(k=>[k,true]))};
  return {country:h.country,jurisdiction:h.jurisdiction||h.state,starts:today(),role:tab==='group'?'group_member':'operator',kind:tab==='group'?'group':'legal_entity'};
 });
 const directoryCan=useRegisterActions('directory-business');
 const set=(v:Row)=>{drafts.current[tab]={...v,_base:d._base??snapshot(h,tab)};dirty(true);update(drafts.current[tab])},site=value(h.slug),can=useRegisterActions('hospitals'),edit=editable&&can('edit'),verify=editable&&can('verify');
 const [problem,report]=useState('');
 const send=(op:string,data=d)=>{
  if(data._base&&data._base!==snapshot(h,tab))return report('This section changed elsewhere. Cancel and review the current details.');
  if(['submit','verify'].includes(op)&&Object.keys(drafts.current).some(k=>k!==tab))return report('Save or discard other section edits before making a decision.');
  if(op==='general'&&Object.keys(basicErrors(data)).length){report('Review the highlighted fields.');return}
  if(op==='clinical'&&(data.value as Row[]).some(x=>!value(x.department).trim()))return report('Enter a name for every department.');
  if(op==='relationship'&&!data.organization&&(!data.createNew||!value(data.name).trim()||!data.country||!value(data.jurisdiction).trim()))return report('Choose an organization or enter its name, country and jurisdiction.');
  if(op==='manager'&&!data.employee)return report('Select an employee to assign.');
  if(op==='contact'&&(!data.contact&&!data.newContact||!data.designation||!data.category||!data.responsibilities))return report('Select a contact and complete designation, representative type and responsibilities.');
  if(['relationship','manager'].includes(op)&&(!data.starts||!!data.ends&&value(data.ends)<=value(data.starts)))return report('Enter a start date and a later first inactive date.');
  report('');const payload={...data};delete payload._base;void save({op,site,version:h.version,revision:h.revision,data:payload});
 };
 const fields=(keys:readonly string[],disabled=!edit)=><Fields keys={keys} data={d} set={set} disabled={disabled}/>;
 const button=(op:string,name:string,enabled=edit)=>(enabled&&<>{problem&&<p role="alert">{problem}</p>}<button hidden={!['onboarding','review'].includes(tab)} id={!['onboarding','review'].includes(tab)?'hd-commit':undefined} className="hd-primary" onClick={()=>send(op)}>{name}</button></>);
 if(tab==='general'||tab==='capacity'||tab==='international')return <>{tab==='capacity'&&<p>Enter a number including zero, mark unavailable or leave blank for not recorded.</p>}{tab==='general'?<Basics data={d} set={set} errors={basicErrors(d)}/>:fields(siteFields[tab])}{button(tab,'Save '+title[tab])}</>;
 if(tab==='clinical'){
  const items=d.value as Row[];
  if(!edit)return items.length?<>{items.map((r,i)=><details open key={i}><summary>{value(r.department)}</summary><dl className="hd-facts">{Object.entries(r).filter(([k,v])=>k!=='department'&&!!v).map(([k,v])=><div key={k}><dt>{captions[k]??pretty(k)}</dt><dd>{display(k,v)}</dd></div>)}</dl></details>)}</>:<p className="hd-empty">No departments recorded.</p>;
  return <><p>Current specialties: {(h.specialty_slugs as string[]??[]).map(id=>specialities.find(s=>s.slug===id)?.name??id).join(', ')||'Not specified'}</p>{items.map((r,i)=>{
   const change=(next:Row)=>set({value:items.map((v,j)=>i===j?next:v)});
   return <fieldset key={i}><legend>Department {i+1}</legend><Fields keys={siteFields.clinical} required={['department']} data={r} set={change} disabled={!edit}/>{edit&&<>{value(r.treatments).split(',').map(x=>x.trim()).filter(Boolean).map((x,j,all)=><button key={j} onClick={()=>change({...r,treatments:all.filter((_,n)=>n!==j).join(', ')})}>{label(x.replaceAll('-',' '))} ×</button>)}<details><summary>Link a published treatment</summary><Picker call={call} site={site} kind="treatment" choose={t=>change({...r,treatments:[r.treatments,t.id].filter(Boolean).join(', ')})}/></details><button onClick={()=>set({value:items.filter((_,j)=>i!==j)})}>Remove department</button></>}</fieldset>})}
   {edit&&<button onClick={()=>set({value:[...items,{}]})}>＋ Department</button>} {button(tab,'Save departments')}</>;
 }
 if(tab==='review'){
  const ready=!(h.missing as string[]).length&&!['suspended','submitted'].includes(value(h.registration))&&!h.verified;
  return <><CompletionSummary h={h}/>{edit&&ready&&<><Fields keys={['reason']} data={d} set={set} required={['reason']}/>{button('submit','Review & Submit')}</>}{!ready&&<p>Review the registration status and any outstanding fields above. Verification is independent of submission.</p>}</>;
 }
 if(tab==='onboarding'){
 const suspended=h.registration==='suspended',submitted=h.registration==='submitted',ready=!(h.missing as string[]).length;
 return <><CompletionSummary h={h}/>
 {verify&&<><Fields keys={['reason']} data={d} set={set} required={['reason']}/><div className="hd-line">
 
 {!suspended&&(submitted||!!h.verified)&&button('correct','Return for correction',verify)}
 {!suspended&&ready&&!!h.current_credential&&!(h.missing_credentials as string[]).length&&!h.verified&&h.provenance==='genuine'&&!h.verification_hold&&button('verify','Verify current site',verify)}
 {suspended?button('restore','Reinstate for review',verify):h.registration!=='draft'&&button('suspend','Suspend registration',verify)}
 {h.verification_hold?button('release','Release verification hold',verify):button('hold','Hold verification',verify)}</div></>}
 {verify&&<details><summary>Additional requirements</summary><div className="hd-line">{optionalRules.map(k=><label key={k}><input type="checkbox" checked={!!d[k]} onChange={e=>set({...d,[k]:e.target.checked})}/>{pretty(k)}</label>)}</div>{fields(['credentials'],false)}<p>List required credential types or categories separated by commas.</p>{button('rules','Save rules and reset review',verify)}</details>}
 <details><summary>Similar hospitals & record origin</summary><ReportCandidates call={call} site={site}/>{verify&&!['synthetic','qa'].includes(value(h.provenance))&&<><Fields keys={['provenance','evidence']} required={['provenance','evidence']} data={d} set={set}/>{button('classify',h.provenance==='unknown'?'Confirm record classification':'Update classification',verify)}</>}</details></>;
 }
 const org=tab==='group'||tab==='legal',manager=tab==='manager',kind=org?'organization':tab,contact=tab==='contact';
 const active=!!h.grouped;
 return <>
 {tab==='group'&&<><p>{active?'Current group memberships':'Standalone hospital · no active group membership'}</p>
 {!!(h.branches as Row[])?.length&&<><h3>Associated branches</h3><div className="hd-line">{(h.branches as Row[]).map(branch=><button key={value(branch.slug)} onClick={()=>open(branch)}>{value(branch.name)} · {value(branch.branch_name)||value(branch.city)} ↗</button>)}</div></>}</>}
 <Table rows={rows} columns={org?['name','role','country','jurisdiction','registration_type','registry_key','starts','ends','current_link']:manager?['name','is_primary','starts','ends','current_link']:['name','category','designation','department','responsibilities','phone','email','method','permission']} action={r=><div className="hd-line">
 {contact&&r.permission==='coordination'&&((r.method==='email'&&r.email&&canRead(actor,'email-inbox'))||(r.method==='whatsapp'&&r.phone&&canRead(actor,'whatsapp-inbox')))?<button onClick={async()=>{const mail=r.method==='email';try{await navigator.clipboard.writeText(value(mail?r.email:r.phone));window.open(moduleHref(mail?'email-inbox':'whatsapp-inbox'),'_blank','noopener')}catch{alert('Copy the contact details from this row and open the approved inbox.')}}}>Copy & open {r.method==='email'?'email':'WhatsApp'} ↗</button>:null}
 {edit&&manager&&!!r.current_link&&<button onClick={()=>set({replaceAssignment:r.id,previousName:r.name,primary:r.is_primary,starts:today()})}>Reassign</button>}
 {edit&&(contact||!!r.current_link)&&<button onClick={()=>{if(contact){if(confirm('Unlink this directory contact?'))send('unlink',{contact:r.id})}else{const ends=prompt('First inactive date · YYYY-MM-DD',today());if(ends)send(manager?'endManager':'endLink',{id:r.id,ends})}}}>{contact?'Unlink':manager?'End assignment':'End link'}</button>}</div>}/>
 {contact&&<p><Link target="_blank" rel="noopener" href={moduleHref('directory-business')}>Contact Directory ↗</Link> · Messaging requires recorded coordination permission and an authorized inbox.</p>}
 {edit&&<><h3>{org?'Organization':manager?'Assign relationship manager':'Representative'}</h3>
 {org&&<label>Organization type<select disabled value={value(d.kind)}><option value="group">Hospital group</option><option value="legal_entity">Legal entity</option></select></label>}
 {org||contact&&directoryCan('create')?<div className="hd-line"><button aria-pressed={!d.createNew} onClick={()=>set({...d,createNew:false,newContact:false})}>Search existing</button><button aria-pressed={!!d.createNew} onClick={()=>set({...d,createNew:true,newContact:contact,organization:'',contact:'',selected:''})}>＋ Create {contact?'directory contact':tab==='group'?'group':'legal entity'}</button></div>:null}
 {!d.createNew&&<Picker call={call} site={site} kind={kind} filterKind={org?value(d.kind):undefined} choose={r=>set({...d,[manager?'employee':kind]:r.id,selected:r.name})}/>}
 {!!d.selected&&<button onClick={()=>set({...d,selected:'',[manager?'employee':kind]:''})}>Clear {value(d.selected)}</button>}
 {org&&!!d.createNew&&<Fields data={d} set={set} required={['name','country','jurisdiction']} keys={['name','country','jurisdiction','registration_type','registry_key']}/>}
 {tab==='legal'&&<label>Relationship *<select value={value(d.role)} onChange={e=>set({...d,role:e.target.value})}><option value="operator">Operator</option><option value="owner">Owner</option></select></label>}
 {manager&&<>{d.replaceAssignment?<p>Reassigning {value(d.previousName)}. The previous assignment ends on the new start date. <button onClick={()=>set({starts:today()})}>Clear handover</button></p>:<p>Select Reassign above for a handover, or choose another manager below.</p>}<label><input type="checkbox" checked={!!d.primary} onChange={e=>set({...d,primary:e.target.checked})}/> Primary manager (leave unchecked for additional)</label></>}
 {contact&&!!d.newContact&&<><Fields keys={['contact_name','email','phone']} data={d} set={set} required={['contact_name']}/><p>Supply an email or international phone number. Manage communication consent separately in the Directory.</p><label><input type="checkbox" checked={!!d.attested} onChange={e=>set({...d,attested:e.target.checked})}/> I confirm these business contact details are accurate and authorized for directory storage. *</label></>}
 <Fields keys={contact?['designation','category','department','responsibilities']:['starts','ends']} required={contact?['designation','category','responsibilities']:['starts']} data={d} set={set}/>
 {button(org?'relationship':tab,'Save link')}</>}</>;
}

function ReportCandidates({call,site}:{call:Call;site:string}){const [offset,set]=useState(0),{rows,data,status}=useRead(call,{op:'candidates',site,offset});return <>{status??<Table rows={rows} columns={['name','city','country','provenance']}/>}{(offset>0||data?.more)&&<Pages offset={offset} set={set} more={data?.more}/>}</>}

function Children({page,call,site,request,refresh,siteName}:{siteName?:string;page:string;call:Call;site:string;request:Request;refresh:()=>void}){
 const [offset,set]=useState(0),[q,search]=useState(''),[status,filter]=useState(''),[selected,select]=useState<Row|null>(),[after,next]=useState('');
 const can=useRegisterActions(page),credential=page==='hospital-credentials';
 const list=useRead(call,{op:'children',page,site,q,status,offset});
 const labels=useRead(call,selected===null&&!site?{op:'labels',page,after}:null);
 const [historyOffset,historyPage]=useState(0);
 const history=useRead(call,credential&&selected?.id?{op:'history',page,id:selected.id,offset:historyOffset}:null);
 const options=selected?[{id:selected.hospital_slug,name:selected.hospital_name}]:site?[{id:site,name:siteName||'Selected hospital'}]:labels.rows;
 return <section data-welmity-editing={selected!==undefined?'true':'false'}><h2>{title[page]}</h2><p>{credential?'Only evidence references. No document uploads. Archive with a reason to suspend; re-review to reinstate.':'Restricted terms remain separate from the hospital profile.'}</p>
 <div className="hd-line"><input type="search" aria-label="Search records" placeholder="Hospital or record" value={q} onChange={e=>{search(e.target.value);set(0)}}/><select aria-label="Status" value={status} onChange={e=>{filter(e.target.value);set(0)}}><option value="">All statuses</option>{(credential?filterOptions.credential:['draft','active','expired','archived']).map(s=><option key={s}>{s}</option>)}</select>
 {can('create')&&(credential||can('financial'))&&<button onClick={()=>select(null)}>＋ New record</button>}</div>
 {list.status??<Table rows={credential?list.rows.map(r=>({...r,renewal:r.expired?'Expired':r.expiring?'Renewal due':!r.expires_on?'No expiry recorded':r.status==='confirmed'?'Current':'Awaiting confirmation'})):list.rows} columns={credential?['hospital_name','kind','category','issuer','reference','issued_on','expires_on','status','renewal','suspension_reason']:['hospital_name','title','kind','status','expires_on']} action={r=><button onClick={()=>{historyPage(0);select(r)}}>Open</button>}/>}
 <Pages offset={offset} set={set} more={list.data?.more}/>
 {selected===null&&!site&&<div className="hd-line">{labels.status}<button onClick={()=>next('')}>First sites</button>{labels.rows.length===25&&<button onClick={()=>next(value(labels.rows.at(-1)?.id))}>More sites</button>}<button onClick={()=>select(undefined)}>Cancel</button>{labels.rows.map(r=><button key={value(r.id)} onClick={()=>select({pick:r.id,name:r.name})}>{value(r.name)}</button>)}</div>}
 {(selected!==undefined&&(selected||site))&&<Detail module={page} row={selected?.pick?null:selected} options={selected?.pick?[{id:selected.pick,name:selected.name}]:options} write={can('edit')} verify={can('verify')} publish={false} request={request} refresh={refresh} onClose={()=>select(undefined)} history={credential&&selected?.id?<details><summary>Review history</summary>{history.status??<History rows={history.rows}/>}{(historyOffset>0||history.data?.more)&&<Pages offset={historyOffset} set={historyPage} more={history.data?.more}/>}</details>:null}/>}
 </section>;
}
function Profile(props:FormProps&{allowed:string[];jump:(k:string,edit?:boolean)=>void;drafts:Drafts;open:(r:Row)=>void;media:ReactNode;siteName:string;editable:boolean;present:(r:Row)=>void;site:string;tab:string;request:Request;refresh:()=>void}){
 const {site,tab,call,request,refresh}=props,[offset,set]=useState(0);
 const can=useRegisterActions('hospitals'),child=tab.startsWith('hospital-'),{data,rows,status}=useRead(call,{op:'detail',site,tab:child?'summary':tab,offset});
 useEffect(()=>{if(data?.site)props.present(data.site)},[data,props.present]);
 if(child)return <>{status}<Children page={tab} siteName={props.siteName} site={site} call={call} request={request} refresh={refresh}/></>;
 if(!data?.site)return status;
 const h=data.site;
 if(tab==='portal'||tab==='partnership')return <section><h2>{title[tab]}</h2><dl className="hd-facts">{(tab==='portal'?['portal','listing','verified','onboarding']:['partnership','registration','verified']).map(k=><div key={k}><dt>{pretty(k)}</dt><dd>{display(k,h[k])}</dd></div>)}</dl><p>Registration does not activate a partnership, portal or public listing. Eligible verified non-partners can be listed independently.</p>{tab==='partnership'&&props.allowed.includes('hospital-commercial')&&<button onClick={()=>props.jump('hospital-commercial')}>Commercial information</button>}{tab==='partnership'&&canRead(props.actor,'hospital-partnerships')&&<PartnershipSummary key={site} site={site} request={request}/>}</section>;
 return <section><h2>{title[tab]}</h2>
  {['review','onboarding'].includes(tab)&&<Review h={h} final={tab==='review'} allowed={props.allowed} title={title} jump={props.jump} canEdit={can('edit')}/>} 
  {tab==='media'?props.media:
  !props.editable&&['general','capacity','international'].includes(tab)?<dl className="hd-facts">{siteFields[tab as 'general'|'capacity'|'international'].filter(k=>!['slug','logo_ref','photo_refs','group_name'].includes(k)).map(k=><div key={k}><dt>{captions[k]??label(k)}</dt><dd>{(h.value as Row)?.[k+'_unavailable']?'Unavailable':display(k,(h.value as Row)?.[k]??h[k])==='—'?'Not recorded':display(k,(h.value as Row)?.[k]??h[k])}</dd></div>)}</dl>:
 tab==='history'?<><Report call={call} op="history" site={site}/><Report call={call} op="activity" site={site}/></>:<fieldset className="hd-body"><SectionForm key={String(props.editable)+value(h.revision)+":"+value(h.version)} {...props} h={h} rows={rows}/></fieldset>}
 {(offset>0||data.more)&&<Pages offset={offset} more={data.more} set={set}/>}</section>;
}
export default function HospitalDesk({page,actor,request,denied}:Props){
 const params=useSearchParams(),view=params?.get('view'),linked=params?.get('hospital');
 const [tab,setTab]=useState(page==='hospitals'?(view==='reports'?'reports':'register'):page),[site,select]=useState(''),[message,note]=useState(''),[busy,wait]=useState(false),[revision,bump]=useState(0),[editing,dirty]=useState(false);
 const [home,setHome]=useState(tab),[header,present]=useState<Row>({}),[editable,edit]=useState(false);
 const flights=useHospitalImages(),[pending,queue]=useState<Batch[]>([]);
 const drafts=useRef<Record<string,Row>>({}),scroll=useRef<Record<string,number>>({}),article=useRef<HTMLElement>(null);
 useEffect(()=>{const el=article.current;if(!el)return;const top=scroll.current[tab]??0;el.scrollTop=top;
  const observer=new ResizeObserver(()=>{if(el.scrollHeight>=el.clientHeight+top){el.scrollTop=top;observer.disconnect()}});
  if(top&&el.lastElementChild)observer.observe(el.lastElementChild);return()=>observer.disconnect();
 },[site,tab]);
 const modal=Boolean(site)||tab==='create',dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(!modal)return;const el=dialog.current!,opener=document.activeElement;el.showModal();return()=>{el.close();if(opener instanceof HTMLElement)opener.focus({preventScroll:true})}},[modal]);
 const cache=useRef(new Map<string,{until:number;data:Result}>()),inflight=useRef(new Map<string,{task:Promise<Result>;abort:AbortController;users:number}>());
 const can=useRegisterActions('hospitals');
 // Parent contentKey includes identity, permissions and EMS scope generation.
 const [call]=useState<Call>(()=>(body:Row,signal?:AbortSignal)=>{
  const key=JSON.stringify(body),safe=['summary','coverage','renewals','detail','children','history','candidates'].includes(String(body.op)),hit=cache.current.get(key);
  if(safe&&hit&&hit.until>Date.now())return Promise.resolve(hit.data);
  let entry=inflight.current.get(key);
  if(!entry||!signal){
   const abort=new AbortController();
   const timeout=signal?window.setTimeout(()=>abort.abort(),20000):undefined;
   const task=(request('',{action:'hospital-desk',page,...body},abort.signal) as Promise<Result>).then(data=>{
    if(safe&&!abort.signal.aborted){if(cache.current.size>=16)cache.current.delete(cache.current.keys().next().value!);cache.current.set(key,{data,until:Date.now()+30000})}return data;
   }).catch(e=>{if(e.status===401)window.location.replace('/admin?sessionExpired=1');if(e.status===403){cache.current.clear();for(const job of inflight.current.values())job.abort.abort();inflight.current.clear();drafts.current={};queue([]);present({});select('');setTab(home);dirty(false);edit(false);denied()}throw e}).finally(()=>{clearTimeout(timeout);if(inflight.current.get(key)?.abort===abort)inflight.current.delete(key)});
   entry={abort,task,users:0};if(signal)inflight.current.set(key,entry);
  }
  const current=entry;current.users++;signal?.addEventListener('abort',()=>{if(--current.users===0){current.abort.abort();if(inflight.current.get(key)===current)inflight.current.delete(key)}},{once:true});return current.task;
 });
 const refresh=()=>{cache.current.clear();for(const e of inflight.current.values())e.abort.abort();inflight.current.clear();bump(n=>n+1);dirty(!!Object.keys(drafts.current).length)};
 useResumeRead(()=>{cache.current.clear();for(const entry of inflight.current.values())entry.abort.abort();inflight.current.clear();bump(n=>n+1)},!busy&&!modal&&!editing,'hospitals');
 function go(next:string,id=''){
  if(busy)return;
  if(id&&id===site){
   scroll.current[tab]=article.current?.scrollTop??0;note('');edit(!!drafts.current[next]);setTab(next);return;
  }
  if((editing||!!pending.length)&&!confirm('Discard unsaved changes and pending files?'))return;
  drafts.current={};scroll.current={};queue([]);dirty(false);note('');edit(next==='create');present({});
  if(!id&&next!=='create')setHome(next);
  setTab(next);select(id);
 }
 const open=(r:Row)=>go('general',value(r.slug));
 const allowed=[...steps,'partnership','hospital-commercial','portal','history'].filter(k=>k==='media'?can('file-view'):k==='contact'?canRead(actor,'directory-business'):!k.startsWith('hospital-')||canRead(actor,k));
 const sequence=steps.filter(k=>allowed.includes(k)),active=tab==='create'?'general':tab,index=sequence.indexOf(active),next=index>=0?sequence[index+1]:undefined;
 const advance=useRef(false),saving=useRef(false),opened=useRef(false);
 const hint='welmity.hospital.step:'+actor.id+':'+site;
 useEffect(()=>{
  if(page!=='hospitals')return;
  if(opened.current){const id=linked&&/^[a-z0-9-]{1,100}$/.test(linked)?linked:'';go(id?'general':view==='reports'?'reports':'register',id);if(id)setHome('register');return}
  opened.current=true;
  const slug=new URLSearchParams(window.location.search).get('hospital');
  if(slug&&/^[a-z0-9-]{1,100}$/.test(slug)){setHome('register');select(slug);setTab('general')}
 },[page,view,linked]);
 useEffect(()=>{
  if(!site)return;
  dialog.current?.querySelector('nav [aria-current=step]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  if(tab!=='general'&&steps.includes(tab))try{localStorage.setItem(hint,tab)}catch{}
 },[site,tab,hint]);
 function jump(k:string,write=false){
  if(!site||busy||!allowed.includes(k))return;
  if(k!==tab)go(k,site);
  if(write&&steps.includes(k)&&!['media','hospital-credentials'].includes(k)&&(k==='onboarding'?can('verify'):can('edit')&&(k!=='review'||ready)))edit(true);
 }
 function resume(){
  let last='';try{last=localStorage.getItem(hint)??''}catch{}
  const missing=(header.missing as string[]|undefined)??[];
  jump(sequence.includes(last)?last:missing.length?destination(missing[0]):'review',true);
 }
 function commit(move:boolean){
  const button=dialog.current?.querySelector<HTMLButtonElement>('#hd-commit');
  if(!button||busy)return;
  advance.current=move;button.click();advance.current=false;
 }
 const save:Save=async(body,done)=>{
  if(busy||saving.current)return;
  const move=advance.current;saving.current=true;wait(true);note('');
  try{
   const result=await call(body);
   if(!['preview','export'].includes(String(body.op))){
    if(!['endLink','endManager','unlink'].includes(String(body.op))){delete drafts.current[tab];edit(false)}
    refresh();changed('hospitals');if(tab==='contact')changed('directory-business');note('Saved.');
    if(body.op==='create'){
     select(value(result.slug));if(!body.withFiles)queue([]);
     setTab(body.withFiles?'media':move?'legal':'general');edit(!body.withFiles&&move&&can('edit'));return;
    }
    if(move&&next){scroll.current[tab]=article.current?.scrollTop??0;setTab(next);edit(!!drafts.current[next]||can('edit')&&!['hospital-credentials','media','onboarding'].includes(next))}
   }
   done?.(result);
  }catch(e){note((e as Error).message);article.current?.scrollTo(0,0)}finally{saving.current=false;wait(false)}
 };
 useEffect(()=>{if(!editing&&!pending.length)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[editing,pending.length]);
 useEffect(()=>{
  if(!site||busy||editing||editable||pending.length)return;
  const resumeView=()=>{if(!document.hidden&&navigator.onLine&&dialog.current?.open&&!dialog.current.querySelector('dialog[open],input:focus,textarea:focus,select:focus,[data-welmity-editing=true]'))refresh()};
  window.addEventListener('online',resumeView);document.addEventListener('visibilitychange',resumeView);
  return()=>{window.removeEventListener('online',resumeView);document.removeEventListener('visibilitychange',resumeView)};
 },[site,busy,editing,editable,pending.length]);
 const media=can('file-view')?<HospitalMedia site={site} initial={pending} consume={remaining=>queue(remaining??[])} refresh={refresh} flights={flights} lock={wait}/>:null;
 const form={call,actor,save,dirty};
 const close=()=>go(home),child=tab.startsWith('hospital-');
 const ready=!!header.completion&&!header.incomplete&&!header.verified&&!['submitted','suspended'].includes(value(header.registration));
 const writable=!!site&&index>=0&&!child&&tab!=='media'&&(tab==='onboarding'?can('verify'):can('edit')&&(tab!=='review'||ready));
 const regular=tab==='create'||writable&&editable&&!['review','onboarding'].includes(tab);
 const notice=message&&<p role="status" className="hd-note">{message}</p>;
 return <Images.Provider value={flights}><ReadEpoch.Provider value={revision}><div className="hd" data-welmity-editing={editing?'true':'false'}>
 <header><div><small>WELMITY / HEALTHCARE NETWORK</small><h1>{title[home]||'Hospital Register'}</h1><p>{title[home]} · Internal operations</p></div></header>
 {page==='hospitals'&&<nav>{['overview','register',...(can('create')?['create']:[]),'reports'].map(k=><button key={k} aria-pressed={home===k} onClick={()=>go(k)}>{title[k]}</button>)}</nav>}
 {!modal&&notice}
  {page==='hospitals'&&actor.is_owner&&!actor.qa_account&&!modal&&<PartnerDesk request={request}/>}
 <fieldset className="hd-body" disabled={busy}>{page==='hospital-commercial'&&canRead(actor,'hospital-partnerships')&&<p><a href={moduleHref('hospital-partnerships')}>Commercial versions &amp; negotiation workspace →</a></p>}{home==='register'?<Register request={request} complete={refresh} removable={actor.removalPages?.includes('hospitals')} call={call} open={open} save={save}/>:page!=='hospitals'?<Children page={page} call={call} site="" request={request} refresh={refresh}/>:<><div className="hd-metrics">{['summary','coverage','renewals'].map(op=><Metrics key={op} op={op} call={call}/>)}</div>{home==='reports'&&<Report call={call} op="distribution"/>}<Report call={call} op="activity" open={open}/></>}</fieldset>
 {modal&&<dialog ref={dialog} className="hd-sheet hg" aria-labelledby="hd-title" onCancel={e=>{e.preventDefault();close()}}>
 <header><Logo row={header}/><div><small>{value(header.hospital_id)||'WELMITY / REGISTRATION'}</small><h2 id="hd-title">{value(header.name)||(site?'Hospital profile':'Register a hospital')}</h2>
 {site&&canRead(actor,'doctor-affiliations')&&<a href={moduleHref('doctor-affiliations')+'&site='+encodeURIComponent(site)} target="_blank" rel="noopener">View & manage branch doctors ↗</a>}
 {header.registration!=null?<p>{pretty(value(header.registration))} · {header.verified?'Verified':header.verification_hold?'Verification held':'Not verified'} · Partnership: {pretty(value(header.partnership))} · Portal: {pretty(value(header.portal))} · Listing: {pretty(value(header.listing))}</p>:<p>One operating site per draft · Number assigned on save</p>}</div>
 <div className="hg-progress"><b>{header.completion?progress(header)+'%':'—'} · Registration</b><progress aria-label="Saved registration completeness" max={100} value={progress(header)}/></div>
 <button aria-label="Close hospital" disabled={busy} onClick={close}>×</button></header>
 <div className="hd-pane"><Journey h={header} active={active} allowed={allowed} title={title} jump={jump} dirty={drafts.current} busy={busy} creating={!site}/>
 <article ref={article} key={site+tab} tabIndex={0} aria-label={title[tab]}>{notice}<fieldset className="hd-body" disabled={busy}>
 {site&&tab==='general'&&canRead(actor,'hospital-outreach')&&<Acquisition key={site} site={site} request={request}/>}
 {site?<Profile allowed={allowed} jump={jump} drafts={drafts} open={open} media={media} key={site+tab} {...form} site={site} tab={tab} request={request} refresh={refresh} siteName={value(header.name)} editable={editable} present={present}/>:<Intake resume={id=>go('general',id)} pending={pending} queue={queue} {...form}/>}
 </fieldset></article></div>
 <footer><span role="status">{busy?'Working…':editable?'Editing':'Viewing'}{editing?' · Unsaved changes':''}</span>
 {index>0&&<button disabled={busy} onClick={()=>jump(sequence[index-1])}>Previous</button>}
 {regular&&<><button disabled={busy} onClick={()=>commit(false)}>{header.registration==='registered'?'Save changes':'Save Draft'}</button><button className="hg-next" disabled={busy} onClick={()=>commit(true)}>Save &amp; Continue</button></>}
 {writable&&!editable&&<button className="hd-primary" disabled={busy} onClick={()=>edit(true)}>{tab==='review'?'Review & Submit':tab==='onboarding'?'Review actions':'Edit section'}</button>}
 {writable&&editable&&<button disabled={busy} onClick={()=>{if(drafts.current[tab]&&!confirm('Discard edits to this section?'))return;delete drafts.current[tab];dirty(!!Object.keys(drafts.current).length);edit(false);note('')}}>Cancel edit</button>}
 {site&&next&&(!regular||!drafts.current[tab])&&<button className="hg-next" disabled={busy} onClick={()=>jump(next,next==='review'&&ready)}>{next==='review'?'Final review':regular?'Continue without changes':'Next'}</button>}
 {site&&tab==='general'&&!editable&&!!header.registration&&header.registration!=='registered'&&<button disabled={busy} onClick={resume}>Continue Registration</button>}
 <button disabled={busy} onClick={close}>Close</button></footer></dialog>}
 </div></ReadEpoch.Provider></Images.Provider>;
}

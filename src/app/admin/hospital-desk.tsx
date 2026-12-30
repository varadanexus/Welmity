'use client';
import {useResumeRead,changed} from './use-safe-refresh';
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import ProviderRemoval from './provider-removal';
import Link from 'next/link';
import {canRead,moduleHref,type CommandActor} from './command-navigation';
import {useRegisterActions} from './register-authority';
import {Detail} from './hospital-workspace';
import {specialities} from '../../lib/specialities';
import {filterOptions,intake,numericFields,optionalRules,provenance,siteFields} from '../../lib/admin/site-fields';
import HospitalMedia,{HospitalImage,DropFiles,useHospitalImages,type Batch} from './hospital-media';
import './hospital-desk.css';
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
const title:Record<string,string>={overview:'Executive Overview',register:'Hospital Register',create:'Registration & Onboarding',reports:'Reports & Analytics',general:'General information',media:'Logo, photos & documents',onboarding:'Registration summary',group:'Groups & Branches',legal:'Legal Entities & Ownership',clinical:'Departments & Specialties',capacity:'Infrastructure & Facilities',international:'International Patient Services',contact:'Contacts & Representatives',manager:'Relationship Managers',history:'Audit & Revision History','hospital-credentials':'Accreditations & Licences','hospital-commercial':'Commercial information'};
const metricNames:Record<string,string>={sites:'Operating sites',registered:'Registered hospitals',verified:'Verified profiles',partners:'Active partners',nonpartners:'Verified non-partners',pending:'Pending registrations',incomplete:'Incomplete onboarding',awaiting:'Awaiting verification',managed:'Sites with managers',suspended:'Suspended',countries:'Countries',cities:'Locations',groups:'Hospital groups',branches:'Branches',specialties:'Specialties',assignments:'Manager assignments',due:'Credential renewals due'};
const blank:Row[]=[];
const ReadEpoch=createContext(0);
function useRead(call:Call,args:Row|null){
 const epoch=useContext(ReadEpoch),key=JSON.stringify(args),[state,set]=useState<{key:string;data?:Result;error?:string}>({key:''});
 useEffect(()=>{if(!args)return;const c=new AbortController();const timer=setTimeout(()=>{void call(args,c.signal).then(data=>{if(!c.signal.aborted)set({key,data})},e=>{if(!c.signal.aborted)set(old=>old.key===key&&old.data&&![401,403,404].includes(e.status)?old:{key,error:e.message})})},args.q?240:0);return()=>{clearTimeout(timer);c.abort()}},[call,key,epoch]);
 const active=state.key===key?state:null;
 return {data:active?.data,rows:active?.data?.rows??blank,status:!args?null:active?.error?<p role="alert" className="wa-error">{active.error}</p>:!active?.data?<p role="status">Loading…</p>:null};
}
function Pages({offset,more,set,size=25}:{offset:number;more?:boolean;set:(x:number)=>void;size?:number}){return <div className="hd-line"><button disabled={!offset} onClick={()=>set(Math.max(0,offset-size))}>← Previous</button><span>Page {offset/size+1}</span><button disabled={!more} onClick={()=>set(offset+size)}>Next →</button></div>}
function Table({rows,columns,action}:{rows:Row[];columns:string[];action?:(r:Row)=>ReactNode}){
 return !rows.length?<p className="hd-empty">No records in this view.</p>:<div className="hd-scroll"><table><thead><tr>{action&&<th>Action</th>}{columns.map(k=><th key={k}>{label(k)}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{action&&<td>{action(r)}</td>}{columns.map(k=><td key={k}>{typeof r[k]==='boolean'?r[k]?'Yes':'No':value(r[k]).replace(/T00:00:00.000Z$/,'')||'—'}</td>)}</tr>)}</tbody></table></div>;
}
function Metrics({call,op}:{call:Call;op:string}){const {status,data}=useRead(call,{op});return <>{status}{Object.entries(data??{}).map(([k,v])=><div className="hd-metric" key={k}><strong>{value(v)||'—'}</strong><span>{metricNames[k]??label(k)}</span></div>)}</>}
function Report({call,op,site,open}:{call:Call;op:string;site?:string;open?:(r:Row)=>void}){
 const [offset,set]=useState(0),{status,data,rows}=useRead(call,{op,offset,site});
 return <section><h3>{op==='activity'?'Recent authorized activity':op==='history'?'Revision ledger':'Geographic coverage'}</h3>{status??<Table rows={rows} columns={op==='activity'?['name','action','created_at']:op==='history'?['relation_name','revision','version','stage','provenance','actor','recorded_at']:['country','state','city','sites','verified']} action={open?r=><button onClick={()=>open(r)}>Open</button>:undefined}/>}{(offset>0||data?.more)&&<Pages offset={offset} more={data?.more} set={set}/>}</section>;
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
 function reset(n=0){set(n);pick([]);stage([])}
 function bulk(op:string){const reason=prompt(`${label(op)} ${selected.length} site(s) · give a reason`);if(reason)void save({op,rows:selected,data:{reason}},()=>pick([]))}
 return <section><div className="hd-line"><input type="search" placeholder="Hospital ID, name, city or branch" aria-label="Search hospitals" value={q} onChange={e=>{search(e.target.value);reset()}}/><select aria-label="Page size" value={size} onChange={e=>{limit(+e.target.value);reset()}}>{[25,40,60].map(n=><option key={n}>{n}</option>)}</select><button onClick={()=>{filter({});search('');reset()}}>Reset filters</button></div>
 <details><summary>Filters & ordering · {Object.values(filters).filter(Boolean).length} selected</summary><div className="hd-grid">{['country','state','city','hospital_type','group','branch_name','manager','specialty',...Object.keys(filterOptions)].filter(k=>k!=='credential'||credentials('read')).map(k=>{
  const props={value:value(filters[k]),onChange:(e:{target:{value:string}})=>{filter({...filters,[k]:e.target.value});reset()}};
  return <label key={k}>{label(k)}{k==='specialty'?<select {...props}><option value="">All specialties</option>{specialities.map(s=><option key={s.slug} value={s.slug}>{s.name}</option>)}</select>:filterOptions[k]?<select {...props}><option value="">Any</option>{filterOptions[k].map(x=><option key={x}>{x}</option>)}</select>:<input {...props} placeholder={k==='country'?'ISO code':''}/>}</label>})}</div></details>
 {can('create')&&<details><summary>CSV intake · preview before import</summary><button onClick={()=>csv([])}>Download template</button> <input type="file" accept=".csv" onChange={async e=>{const file=e.target.files?.[0];show([]);note('');if(!file)return;try{if(file.size>16000)throw Error('Split into smaller files (16 KB maximum).');show((await call({op:'preview',rows:parseCSV(await file.text())})).rows??[])}catch(error){note((error as Error).message)}}}/>{err&&<p role="alert">{err}</p>}{preview.length>0&&<><Table rows={preview} columns={['name','city','candidate','conflict']}/><button disabled={preview.some(r=>r.conflict)} onClick={()=>{if(confirm('I reviewed possible duplicates and confirm these are distinct operating sites.'))void save({op:'import',distinct:true,rows:preview.map(r=>Object.fromEntries(intake.map(k=>[k,r[k]])))},()=>show([]))}}>Import drafts</button></>}</details>}
 {removable&&<div className="hd-line"><ProviderRemoval page="hospitals" keys={selected.map(r=>String(r.slug))} request={request} complete={()=>{reset();show([]);complete()}}/></div>}
 {!!selected.length&&<div className="hd-line">{selected.length} selected {can('edit')&&<button onClick={()=>bulk('submit')}>Submit</button>}{can('verify')&&<><button onClick={()=>bulk('suspend')}>Suspend</button><button onClick={()=>bulk('restore')}>Reinstate for review</button></>}{['edit','verify','publish','unpublish'].every(can)&&<button onClick={()=>void save({op:'export',rows:selected},d=>stage(d.rows??[]))}>Preview CSV export</button>}</div>}
 {download.length>0&&<details open><summary>Export preview · {download.length} sites</summary><Table rows={download} columns={intake}/><button onClick={()=>{csv(download);stage([])}}>Download CSV</button> <button onClick={()=>stage([])}>Cancel</button></details>}
 {status??<Table rows={rows} columns={['hospital_id','name','city','country','group_label','registration','verified','provenance','incomplete']} action={r=><div className="hd-line"><Logo row={r}/><input type="checkbox" aria-label={'Select '+value(r.name)} checked={ids.includes(String(r.slug))} onChange={e=>{stage([]);pick(e.target.checked?[...ids,String(r.slug)]:ids.filter(s=>s!==r.slug))}}/><button onClick={()=>open(r)}>Open</button></div>}/>}
 <Pages offset={offset} size={size} set={reset} more={data?.more}/></section>;
}
const captions:Record<string,string>={slug:'Immutable site slug',country:'Country · ISO 2',zone:'IANA timezone',currency:'Currency · ISO 3',group_name:'Legacy group label',branch_name:'Branch name',description:'Profile description',treatments:'Treatment guide slugs · comma separated',as_of:'Capacity as of',ends:'End date · exclusive',registry_key:'Registry identifier',evidence:'Evidence reference · no files',reason:'Reason / review note'};
function Fields({keys,data,set,disabled=false}:{keys:readonly string[];data:Row;set:(r:Row)=>void;disabled?:boolean}){
 return <div className="hd-grid">{keys.filter(k=>!['slug','treatments','logo_ref','photo_refs'].includes(k)).map(k=>{
  const props={disabled,value:value(data[k]),onChange:(e:{target:{value:string}})=>set({...data,[k]:e.target.value})};
  return <label key={k}>{captions[k]??label(k)}{k==='specialty'?<select {...props}><option value="">Select specialty</option>{specialities.map(s=><option key={s.slug} value={s.slug}>{s.name}</option>)}</select>:k==='provenance'?<select {...props}>{provenance.map(p=><option key={p}>{p}</option>)}</select>:['address','description','reason','responsibilities','facilities','services'].includes(k)?<textarea {...props}/>:<input {...props} type={['starts','ends','as_of'].includes(k)?'date':numericFields.includes(k)?'number':'text'} min={numericFields.includes(k)?0:undefined} placeholder={k==='zone'?'Asia/Kolkata':numericFields.includes(k)?'Unknown / undisclosed':''}/>}</label>})}</div>;
}
function Picker({call,kind,site,choose}:{call:Call;kind:string;site?:string;choose:(r:Row)=>void}){
 const [q,search]=useState(''),{rows,status}=useRead(call,{op:'lookup',kind,site,q});
 return <div className="hd-line"><input type="search" aria-label={'Search '+kind} placeholder={'Find '+kind} value={q} onChange={e=>search(e.target.value)}/>{status??<select aria-label={'Choose '+kind} value="" onChange={e=>choose(rows[+e.target.value])}><option value="" disabled>{rows.length?'Choose '+kind:'No matches'}</option>{rows.map((r,i)=><option key={i} value={i}>{[r.name,r.organization,r.kind,r.country].filter(Boolean).join(' · ')}</option>)}</select>}</div>;
}
type FormProps={call:Call;save:Save;actor:CommandActor;dirty:(v:boolean)=>void};
function Basics(props:{data:Row;set:(v:Row)=>void;disabled?:boolean}){
 return <><h3>Basic hospital information</h3><Fields {...props} keys={['name','hospital_type','city','website','description']}/>
 <h3>Legal identity & location</h3><Fields {...props} keys={['country','state','address','postal_code','jurisdiction','zone','currency']}/>
 <h3>Group & branch labels</h3><Fields {...props} keys={['group_name','branch_name']}/></>;
}
function Intake({call,save,actor,dirty,open,queue}:FormProps&{queue:(files:Batch)=>void;open:(r:Row)=>void}){
 const can=useRegisterActions('hospitals');
 const [d,set]=useState<Row>({}),[lead,select]=useState<Row>({}),[preview,show]=useState<Row>();
 return <section><h2>Free EMS registration</h2><p>One draft per operating site. Start with the name, city and description. Save to receive an ID and resume later from the register. Complete evidence and local requirements before verification.</p>
 {canRead(actor,'leads-hospitals')&&<details><summary>Convert a qualified hospital enquiry</summary><Picker call={call} kind="lead" choose={r=>{select(r);dirty(true)}}/>{!!lead.id&&<button onClick={()=>select({})}>Remove {value(lead.name)}</button>}</details>}
 <Basics data={d} set={v=>{set(v);show(undefined);dirty(true)}}/>
 {can('file-upload')&&<details><summary>Save draft and add files</summary><p>Choosing files creates a draft after duplicate review. Enter name, city and description first.</p><DropFiles onBatch={batch=>void save({op:'preview',rows:[d]},result=>{
  const candidate=result.rows?.[0];show(candidate);if(!candidate||candidate.conflict||candidate.candidate&&!confirm('Possible duplicate. Confirm a distinct operating site?'))return;
  queue(batch);void save({op:'create',data:d,lead:lead.id,leadRevision:lead.revision,distinct:!!candidate.candidate,withFiles:true});
 })}/></details>}
 {preview&&<p>{preview.conflict?'Please repeat the duplicate check.':preview.candidate?'Possible duplicate — review the register before confirming a separate site.':'No matching name or address found.'}</p>}
 <button onClick={()=>void save({op:'preview',rows:[d]},r=>show(r.rows?.[0]))}>Check duplicates</button> {preview&&!preview.conflict&&<button className="hd-primary" onClick={()=>{if(!preview.candidate||confirm('Confirm a distinct operating site?'))void save({op:'create',data:d,lead:lead.id,leadRevision:lead.revision,distinct:!!preview.candidate},open)}}>Save draft{lead.id?' from '+lead.name:''}</button>}</section>;
}
function SectionForm({call,save,dirty,actor,h,tab,rows}:FormProps&{h:Row;tab:string;rows:Row[]}){
 const [d,update]=useState<Row>(()=>{
  if(tab==='clinical')return {value:h.value??[]};
  if(tab==='capacity')return {...h.value as Row,beds:h.beds,icu_beds:h.icu_beds,facilities:h.facilities};
  if(tab==='international')return h.value as Row??{};
  if(tab==='general')return h;
  if(tab==='onboarding')return {provenance:h.provenance,credentials:(h.required_credentials as string[]??[]).join(', '),...Object.fromEntries((h.requirements as string[]??[]).map(k=>[k,true]))};
  return {role:tab==='group'?'group_member':'operator',kind:tab==='group'?'group':'legal_entity'};
 });
 const set=(v:Row)=>{dirty(true);update(v)},site=value(h.slug),can=useRegisterActions('hospitals'),edit=can('edit'),verify=can('verify');
 const send=(op:string,data=d)=>void save({op,site,version:h.version,revision:h.revision,data});
 const fields=(keys:readonly string[],disabled=!edit)=><Fields keys={keys} data={d} set={set} disabled={disabled}/>;
 const button=(op:string,name:string,enabled=edit)=>(enabled&&<button className="hd-primary" onClick={()=>send(op)}>{name}</button>);
 if(tab==='general'||tab==='capacity'||tab==='international')return <>{tab==='capacity'&&<p>Static capacity, not live availability. Leave unknown or undisclosed quantities blank.</p>}{tab==='general'?<Basics data={d} set={set} disabled={!edit}/>:fields(siteFields[tab])}{button(tab,'Save '+title[tab])}</>;
 if(tab==='clinical'){
  const items=d.value as Row[];
  return <><p>Recorded specialty references: {(h.specialty_slugs as string[]??[]).map(id=>specialities.find(s=>s.slug===id)?.name??id).join(', ')||'Not specified'}</p>{items.map((r,i)=>{
   const change=(next:Row)=>set({value:items.map((v,j)=>i===j?next:v)});
   return <fieldset key={i}><legend>Department {i+1}</legend><Fields keys={siteFields.clinical} data={r} set={change} disabled={!edit}/>{edit&&<>{value(r.treatments).split(',').map(x=>x.trim()).filter(Boolean).map((x,j,all)=><button key={j} onClick={()=>change({...r,treatments:all.filter((_,n)=>n!==j).join(', ')})}>{label(x.replaceAll('-',' '))} ×</button>)}<details><summary>Link a published treatment</summary><Picker call={call} site={site} kind="treatment" choose={t=>change({...r,treatments:[r.treatments,t.id].filter(Boolean).join(', ')})}/></details><button onClick={()=>set({value:items.filter((_,j)=>i!==j)})}>Remove department</button></>}</fieldset>})}
   {edit&&<button onClick={()=>set({value:[...items,{}]})}>＋ Department</button>} {button(tab,'Save departments')}</>;
 }
 if(tab==='onboarding')return <><p>Outstanding profile fields: {(h.missing as string[]).join(', ')||'None'} · {value(h.decision)}</p><p>Classification: {value(h.provenance)} · Verification hold: {h.verification_hold?'Yes':'No'}</p>
 {fields(['reason'],!edit&&!verify)}<div className="hd-line">{button('submit','Submit for review')}{button('correct','Return for correction',verify)}{button('verify','Verify current site',verify)}{h.registration==='suspended'?button('restore','Reinstate for review',verify):button('suspend','Suspend registration',verify)}{h.verification_hold?button('release','Release verification hold',verify):button('hold','Hold verification',verify)}</div>
 <details><summary>Applicable requirements</summary><p>Country, timezone, address and description are required. Verification also requires a current confirmed credential.</p><div className="hd-line">{optionalRules.map(k=><label key={k}><input type="checkbox" disabled={!verify} checked={!!d[k]} onChange={e=>set({...d,[k]:e.target.checked})}/>{label(k)}</label>)}</div>{fields(['credentials'],!verify)}<p>List required credential types or categories separated by commas.</p>{button('rules','Save rules and reset review',verify)}</details>
 <h3>Reconciliation</h3><ReportCandidates call={call} site={site}/>{verify&&<>{fields(['provenance','evidence'],false)}{button('classify','Record provenance decision',verify)}</>}</>;
 const org=tab==='group'||tab==='legal',manager=tab==='manager',kind=org?'organization':tab;
 return <><Table rows={rows} columns={org?['name','role','country','jurisdiction','registry_key','starts','ends','current_link']:manager?['name','is_primary','starts','ends','current_link']:['name','category','designation','responsibilities','phone','email','method','permission']} action={edit?r=><button onClick={()=>{if(tab==='contact'){if(confirm('Unlink this directory contact?'))send('unlink',{contact:r.id})}else{const ends=prompt('First inactive date · YYYY-MM-DD');if(ends)send(manager?'endManager':'endLink',{id:r.id,ends})}}}>{tab==='contact'?'Unlink':'End'}</button>:undefined}/>
 {tab==='contact'&&<div className="hd-line">{['directory-business','email-inbox','whatsapp-inbox'].filter(id=>canRead(actor,id)).map(id=><Link key={id} href={moduleHref(id)}>{id==='email-inbox'?'Zoho Mail':id==='whatsapp-inbox'?'WhatsApp':'Contact Directory'}</Link>)}</div>}
 {edit&&<><h3>{org?'Link an existing organization or create one':manager?'Assign employee':'Link directory contact'}</h3><Picker call={call} site={site} kind={kind} choose={r=>set({...d,[manager?'employee':kind]:r.id,selected:r.name})}/>{!!d.selected&&<button onClick={()=>set({...d,selected:'',[manager?'employee':kind]:''})}>Clear {value(d.selected)}</button>}
 {org&&!d.organization&&fields(['name','country','jurisdiction','registry_key'])}
 {tab==='legal'&&<label>Role <select value={value(d.role)} onChange={e=>set({...d,role:e.target.value})}><option>operator</option><option>owner</option></select></label>}
 {manager&&<label><input type="checkbox" checked={!!d.primary} onChange={e=>set({...d,primary:e.target.checked})}/> Primary relationship manager</label>}
 {fields(tab==='contact'?['designation','category','responsibilities']:['starts','ends'])}{button(org?'relationship':tab,'Save link')}</>}</>;
}
function ReportCandidates({call,site}:{call:Call;site:string}){const [offset,set]=useState(0),{rows,data,status}=useRead(call,{op:'candidates',site,offset});return <>{status??<Table rows={rows} columns={['slug','name','city','country','provenance']}/>}{(offset>0||data?.more)&&<Pages offset={offset} set={set} more={data?.more}/>}</>}

function Children({page,call,site,request,refresh,siteName}:{siteName?:string;page:string;call:Call;site:string;request:Request;refresh:()=>void}){
 const [offset,set]=useState(0),[q,search]=useState(''),[status,filter]=useState(''),[selected,select]=useState<Row|null>(),[after,next]=useState('');
 const can=useRegisterActions(page),credential=page==='hospital-credentials';
 const list=useRead(call,{op:'children',page,site,q,status,offset});
 const labels=useRead(call,selected===null&&!site?{op:'labels',page,after}:null);
 const history=useRead(call,credential&&selected?.id?{op:'history',page,id:selected.id}:null);
 const options=selected?[{id:selected.hospital_slug,name:selected.hospital_name}]:site?[{id:site,name:siteName||'Selected hospital'}]:labels.rows;
 return <section data-welmity-editing={selected!==undefined?'true':'false'}><h2>{title[page]}</h2><p>{credential?'Only evidence references. No document uploads. Archive with a reason to suspend; re-review to reinstate.':'Restricted terms remain separate from the hospital profile.'}</p>
 <div className="hd-line"><input type="search" aria-label="Search records" placeholder="Hospital or record" value={q} onChange={e=>{search(e.target.value);set(0)}}/><select aria-label="Status" value={status} onChange={e=>{filter(e.target.value);set(0)}}><option value="">All statuses</option>{(credential?filterOptions.credential:['draft','active','expired','archived']).map(s=><option key={s}>{s}</option>)}</select>
 {can('create')&&(credential||can('financial'))&&<button onClick={()=>select(null)}>＋ New record</button>}</div>
 {list.status??<Table rows={list.rows} columns={credential?['hospital_name','kind','category','issuer','status','expires_on','expired','expiring','suspension_reason']:['hospital_name','title','kind','status','expires_on']} action={r=><button onClick={()=>select(r)}>Open</button>}/>}
 <Pages offset={offset} set={set} more={list.data?.more}/>
 {selected===null&&!site&&<div className="hd-line">{labels.status}<button onClick={()=>next('')}>First sites</button>{labels.rows.length===25&&<button onClick={()=>next(value(labels.rows.at(-1)?.id))}>More sites</button>}<button onClick={()=>select(undefined)}>Cancel</button>{labels.rows.map(r=><button key={value(r.id)} onClick={()=>select({pick:r.id,name:r.name})}>{value(r.name)}</button>)}</div>}
 {(selected!==undefined&&(selected||site))&&<Detail module={page} row={selected?.pick?null:selected} options={selected?.pick?[{id:selected.pick,name:selected.name}]:options} write={can('edit')} verify={can('verify')} publish={false} request={request} refresh={refresh} onClose={()=>select(undefined)} history={credential&&selected?.id?<details><summary>Review history</summary>{history.status??<Table rows={history.rows} columns={['revision','stage','recorded_at']}/>}</details>:null}/>}
 </section>;
}
function Profile(props:FormProps&{media:ReactNode;siteName:string;editable:boolean;present:(r:Row)=>void;site:string;tab:string;request:Request;refresh:()=>void}){
 const {site,tab,call,request,refresh}=props,[offset,set]=useState(0);
 const child=tab.startsWith('hospital-'),{data,rows,status}=useRead(call,child?null:{op:'detail',site,tab,offset});
 useEffect(()=>{if(data?.site)props.present(data.site)},[data,props.present]);
 if(child)return <Children page={tab} siteName={props.siteName} site={site} call={call} request={request} refresh={refresh}/>;
 if(!data?.site)return status;
 const h=data.site;
 return <section><h2>{title[tab]}</h2>
  {tab==='onboarding'&&!props.editable&&props.media&&<details><summary>Logo, photographs and general documents</summary>{props.media}</details>}
  {tab==='media'?props.media:
  !props.editable&&['general','capacity','international'].includes(tab)?<dl className="hd-facts">{siteFields[tab as 'general'|'capacity'|'international'].filter(k=>!['slug','logo_ref','photo_refs'].includes(k)).map(k=><div key={k}><dt>{captions[k]??label(k)}</dt><dd>{value((h.value as Row)?.[k]??h[k])||'Not recorded'}</dd></div>)}</dl>:
 tab==='history'?<><Report call={call} op="history" site={site}/><Report call={call} op="activity" site={site}/></>:<fieldset disabled={!props.editable}><SectionForm key={String(props.editable)+value(h.revision)+":"+value(h.version)} {...props} h={h} rows={rows}/></fieldset>}
 {(offset>0||data.more)&&<Pages offset={offset} more={data.more} set={set}/>}</section>;
}
export default function HospitalDesk({page,actor,request,denied}:Props){
 const [tab,setTab]=useState(page==='hospitals'?'overview':page),[site,select]=useState(''),[message,note]=useState(''),[busy,wait]=useState(false),[revision,bump]=useState(0),[editing,dirty]=useState(false);
 const [home,setHome]=useState(tab),[header,present]=useState<Row>({}),[editable,edit]=useState(false);
 const flights=useHospitalImages(),[pending,queue]=useState<Batch>();
 const modal=Boolean(site)||tab==='create',dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(!modal)return;const el=dialog.current!,opener=document.activeElement;el.showModal();return()=>{el.close();if(opener instanceof HTMLElement)opener.focus({preventScroll:true})}},[modal]);
 const cache=useRef(new Map<string,{until:number;data:Result}>()),inflight=useRef(new Map<string,{task:Promise<Result>;abort:AbortController;users:number}>());
 const can=useRegisterActions('hospitals');
 // Parent contentKey includes identity, permissions and EMS scope generation.
 const [call]=useState<Call>(()=>(body:Row,signal?:AbortSignal)=>{
  const key=JSON.stringify(body),safe=['summary','coverage','renewals'].includes(String(body.op)),hit=cache.current.get(key);
  if(safe&&hit&&hit.until>Date.now())return Promise.resolve(hit.data);
  let entry=inflight.current.get(key);
  if(!entry||!signal){
   const abort=new AbortController();
   const task=(request('',{action:'hospital-desk',page,...body},abort.signal) as Promise<Result>).then(data=>{
    if(safe&&!abort.signal.aborted){if(cache.current.size>=16)cache.current.delete(cache.current.keys().next().value!);cache.current.set(key,{data,until:Date.now()+30000})}return data;
   }).catch(e=>{if(e.status===401)window.location.replace('/admin?sessionExpired=1');if(e.status===403){cache.current.clear();present({});select('');setTab(home);dirty(false);denied()}throw e}).finally(()=>{if(inflight.current.get(key)?.abort===abort)inflight.current.delete(key)});
   entry={abort,task,users:0};if(signal)inflight.current.set(key,entry);
  }
  const current=entry;current.users++;signal?.addEventListener('abort',()=>{if(--current.users===0){current.abort.abort();if(inflight.current.get(key)===current)inflight.current.delete(key)}},{once:true});return current.task;
 });
 const refresh=()=>{cache.current.clear();for(const e of inflight.current.values())e.abort.abort();inflight.current.clear();bump(n=>n+1);dirty(false)};
 useResumeRead(()=>{cache.current.clear();for(const entry of inflight.current.values())entry.abort.abort();inflight.current.clear();bump(n=>n+1)},!busy&&!modal&&!editing,'hospitals');
 function go(next:string,id=''){if(busy||editing&&!confirm('Discard unsaved changes?'))return;queue(undefined);dirty(false);note('');edit(next==='create');if(!id){present({});if(next!=='create')setHome(next)}setTab(next);select(id)}
 const open=(r:Row)=>{if(!busy){present(r);go('general',value(r.slug))}};
 const save:Save=async(body,done)=>{
  if(busy)return;wait(true);note('');try{const result=await call(body);if(!['preview','export'].includes(String(body.op))){refresh();changed('hospitals');note('Saved.');if(body.op==='create'){select(value(result.slug));edit(false);if(!body.withFiles)queue(undefined);setTab(body.withFiles?'media':'onboarding');return}}done?.(result)}catch(e){queue(undefined);note((e as Error).message)}finally{wait(false)}
 };
 useEffect(()=>{if(!editing)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[editing]);
 const media=can('file-view')?<HospitalMedia site={site} initial={pending} consume={()=>queue(undefined)} refresh={refresh} flights={flights} lock={wait}/>:null;
 const form={call,actor,save,dirty},tabs=['general','legal','group','clinical','capacity','international','contact','hospital-credentials','media','onboarding','manager','hospital-commercial','history'];
 const close=()=>go(home),child=tab.startsWith('hospital-');
 const writable=site&&!child&&!['history','media'].includes(tab)&&(can('edit')||tab==='onboarding'&&can('verify'));
 const notice=message&&<p role="status" className="hd-note">{message}</p>;
 return <Images.Provider value={flights}><ReadEpoch.Provider value={revision}><div className="hd" data-welmity-editing={editing?'true':'false'}>
 <header><div><small>WELMITY / HEALTHCARE NETWORK</small><h1>Hospital Management</h1><p>{title[home]} · Internal operations</p></div></header>
 {page==='hospitals'&&<nav>{['overview','register',...(can('create')?['create']:[]),'reports'].map(k=><button key={k} aria-pressed={home===k} onClick={()=>go(k)}>{title[k]}</button>)}</nav>}
 {!modal&&notice}
 <fieldset className="hd-body" disabled={busy}>{home==='register'?<Register request={request} complete={refresh} removable={actor.removalPages?.includes('hospitals')} call={call} open={open} save={save}/>:page!=='hospitals'?<Children page={page} call={call} site="" request={request} refresh={refresh}/>:<><div className="hd-metrics">{['summary','coverage','renewals'].map(op=><Metrics key={op} op={op} call={call}/>)}</div>{home==='reports'&&<Report call={call} op="distribution"/>}<Report call={call} op="activity" open={open}/></>}</fieldset>
 {modal&&<dialog ref={dialog} className="hd-sheet" aria-labelledby="hd-title" onCancel={e=>{e.preventDefault();close()}}>
 <header><Logo row={header}/>
 <div><small>{value(header.hospital_id)||'WELMITY / REGISTRATION'}</small><h2 id="hd-title">{value(header.name)||(site?'Hospital profile':'Register a hospital')}</h2>
 {header.registration!=null?<p>{label(value(header.registration))} · {header.verified?'Verified':'Review needed'} · Partnership: {value(header.partnership)} · {Number(header.incomplete)||0} outstanding fields</p>:<p>Free registration · One operating site per draft</p>}</div>
 <button aria-label="Close hospital" disabled={busy} onClick={close}>×</button></header>
 <div className="hd-pane">{site?<nav aria-label="Hospital sections">{tabs.filter(k=>k==='media'?can('file-view'):k==='contact'?canRead(actor,'directory-business'):!k.startsWith('hospital-')||canRead(actor,k)).map(k=><button key={k} aria-pressed={tab===k} onClick={()=>{if(k!==tab)go(k,site)}}>{title[k]}</button>)}</nav>:<aside><strong>01 · Save a draft</strong><p>Basic details, location and branch</p><strong>02 · Complete the profile</strong><p>Ownership, departments, facilities, international services and contacts</p><strong>03 · Review</strong><p>Credentials and registration summary</p></aside>}
 <article key={tab} tabIndex={0} aria-label={title[tab]}>{notice}<fieldset className="hd-body" disabled={busy}>
 {site?<Profile media={media} key={site+tab} {...form} site={site} tab={tab} request={request} refresh={refresh} siteName={value(header.name)} editable={editable} present={present}/>:<Intake queue={queue} {...form} open={open}/>}
 </fieldset></article></div>
 <footer><span role="status">{busy?'Working…':editing?'Unsaved changes':editable?'Editing':child?'Record actions':'Read only'}</span>
 {writable&&<button className="hd-primary" disabled={busy} onClick={()=>{if(!editing||confirm('Discard unsaved changes?')){dirty(false);edit(!editable)}}}>{editable?'Exit editing':'Edit section'}</button>}
 <button disabled={busy} onClick={close}>Close</button></footer></dialog>}
 </div></ReadEpoch.Provider></Images.Provider>;
}

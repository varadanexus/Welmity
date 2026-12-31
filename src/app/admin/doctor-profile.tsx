'use client';
import {useEffect,useRef,useState} from 'react';
import {sections,needs,fields,missing,issue,substages,type Profile} from '../../lib/admin/doctor-intake';
import type {Call,Result} from './doctor-desk';
import RecordModal,{recordFormId} from './record-modal';
import {useRegisterActions} from './register-authority';
import {FileActions} from './confidential-transfer';
import {uploadFile} from './file-transfer';
import DoctorSpecialties from './doctor-specialties';
import {reconcile} from '../../lib/admin/doctor-specialties';
import {moduleHref} from './command-navigation';
import {clinicalPages} from '../../lib/admin/clinical-fields';

export default function DoctorProfile({record,call,close,saved}:{record:Result;call:Call;close:()=>void;saved:(s:string)=>void}){
 const {slug,version}=record,can=useRegisterActions('doctors'),edit=slug?can('edit')&&['unknown','draft','submitted'].includes(record.registration)&&['draft','submitted'].includes(record.onboarding):can('create');
 const [p,set]=useState<Profile>(record.profile??{}),[step,go]=useState(0),[busy,lock]=useState(false),[error,warn]=useState('');
 const [sites,link]=useState<Profile[]>(record.proposals??[]),[managers,assign]=useState<string[]>(record.managers??[]),[options,offer]=useState<Result>({}),[search,find]=useState('');
 const [history,show]=useState<Result[]>(),[files,list]=useState<Result[]>([]),[page,turn]=useState(0),[revision,bump]=useState(0);
 const [file,pick]=useState<File>(),[category,kind]=useState('Profile photo'),[classification,level]=useState('Confidential'),[replace,target]=useState(''),[hold,keep]=useState(false),[until,retain]=useState('');
 const transfer=useRef<AbortController|null>(null);
 const siteChange=JSON.stringify(sites)!==JSON.stringify(record.proposals??[]),managerChange=JSON.stringify(managers)!==JSON.stringify(record.managers??[]);
 const dirty=!!file||siteChange||managerChange||JSON.stringify(p)!==JSON.stringify(record.profile??{});
 useEffect(()=>{if(!dirty)return;const block=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',block);return()=>window.removeEventListener('beforeunload',block)},[dirty]);
 useEffect(()=>()=>transfer.current?.abort(),[]);
 useEffect(()=>{
  const ac=new AbortController();const t=setTimeout(()=>{
   const op=step===9&&slug&&can('file-view')?'files':(step===5||step===10)&&edit?'options':'';
   if(op)void call({op,slug,search,page},ac.signal).then(v=>{if(!ac.signal.aborted){if(op==='files')list(v.rows);else offer(v)}},e=>{if(!ac.signal.aborted)warn(e.message)});
  },200);return()=>{clearTimeout(t);ac.abort()};
 },[step,search,page,revision]);
 const done=needs.map((keys,i)=>keys.length?keys.every(k=>p[k]?.trim()):i===5?!!(sites.length||record.appointments?.length):i===9?!!files.length:i===10?!!managers.length:record.onboarding==='submitted'&&!dirty);
 async function run(fn:()=>Promise<void>){if(busy)return;lock(true);warn('');try{await fn()}catch(e){warn((e as Error).message)}finally{lock(false)}}
 function save(submit=false){void run(async()=>{
  if(file)throw Error('Upload or clear the selected file first.');
  const invalid=issue(Object.fromEntries(Object.entries(p).filter(([k])=>Object.hasOwn(fields,k))));if(invalid)throw Error(invalid);
  if(submit&&!confirm('Submit this revision for professional review? This does not verify or publish it.'))return;
  const r=await call({op:submit?'submit':'save',slug,version,profile:{...p,...reconcile(p).wire},...(siteChange?{proposals:sites}:{}),...(managerChange?{managers}:{}),confirm:submit});saved(`${submit?'Submitted':'Draft saved'} · revision ${r.version}`);
 })}
 const select=(items:Result[]=[],v:string,change:(x:string)=>void)=><select value={v} onChange={e=>change(e.target.value)}><option value="">Choose…</option>{v&&!items.some(x=>x.id===v)&&<option value={v}>{v}</option>}{items.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>;
 const upload=()=>void run(async()=>{if(!file)return;const ac=new AbortController();transfer.current=ac;
  await uploadFile(file,{action:'doctor-files',op:replace?'replace':'upload',id:replace,slug,filename:file.name,classification,category,until,hold},ac.signal);
  pick(undefined);target('');turn(0);bump(x=>x+1);
 });
 const documents=can('file-view')&&slug;
 const pageKey=step===5?'doctor-affiliations':step===6?'doctor-schedules':[3,4,7].includes(step)?'doctor-expertise':'doctor-credentials';
 const access=useRegisterActions(pageKey);
 return <RecordModal title={p.name||'New doctor'} eyebrow={`${record.reference||'Doctor registration'} · ${done.filter(Boolean).length}/13 sections`} busy={busy} close={()=>{if(!dirty||confirm('Discard unsaved profile changes?'))close()}} write={edit} saveLabel="Save draft" error={error}>
 <div className="dr-guide"><nav>{substages.map((s,i)=><button key={s} disabled={busy} aria-current={step===i?'step':undefined} onClick={()=>go(i)}>{done[i]?'✓':i+1} · {s}</button>)}</nav><section>
 <h3>{step+1}. {sections[step][0]}</h3><p>Intake declarations · verification is independent. * Required for submission.</p>
 {slug&&access('read')&&<a href={moduleHref(pageKey)+'&doctor='+encodeURIComponent(record.reference)} target="_blank" rel="noopener">{clinicalPages[pageKey]} · saved version ↗</a>}
 <form id={recordFormId} onSubmit={e=>{e.preventDefault();if(edit)save()}}><fieldset disabled={!edit||busy} className="dr-fields">
 {step===3&&<DoctorSpecialties value={p} change={v=>set({...p,...v})}/>}
 {Object.entries(sections[step][1]).filter(([k])=>k!=='primary'&&k!=='additional').map(([k,label])=>{const props={value:p[k]??'',maxLength:k==='name'?150:3000,onChange:(e:{target:{value:string}})=>set({...p,[k]:e.target.value})};return <label key={k}>{label}{needs[step].includes(k)?' *':''}{['description','education','clinical_expertise','licences','verification','source','availability'].includes(k)?<textarea {...props}/>:<input {...props} type={['valid_from','expires_on'].includes(k)?'date':'text'}/>}</label>})}
 </fieldset></form>
 {(step===5||step===10)&&edit&&<input placeholder="Search authorized options" value={search} onChange={e=>find(e.target.value)}/>}
 {step===5&&<><p>Proposals only. No automatic confirmation, scheduling or portal access.</p>{record.appointments?.map((x:Result,i:number)=><p key={i}>Confirmed · {x.name} {x.branch_name}</p>)}
 <fieldset disabled={!edit||busy||!can('affiliation-proposal')}>{sites.map((s,i)=>{const update=(k:string,v:string)=>link(sites.map((x,j)=>j===i?{...s,[k]:v}:x));return <article key={i}>Hospital / branch {select(options.hospitals,s.site,x=>update('site',x))}{['department','designation','type','valid_from','expires_on'].map(k=><label key={k}>{k.replace('_',' ')}<input type={k.includes('_')?'date':'text'} maxLength={160} value={s[k]??''} onChange={e=>update(k,e.target.value)}/></label>)}<button onClick={()=>link(sites.filter((_,j)=>j!==i))}>Remove proposal</button></article>})}<button disabled={sites.length>=20} onClick={()=>link([...sites,{site:''}])}>Add proposed affiliation</button></fieldset></>}
 {step===10&&<fieldset disabled={!edit||busy||!can('assign')}>{managers.map((m,i)=><label key={i}>{i?'Additional':'Primary'} manager {select(options.employees,m,v=>assign(managers.map((x,j)=>j===i?v:x)))}<button onClick={()=>assign(managers.filter((_,j)=>j!==i))}>Remove</button></label>)}<button disabled={managers.length>=12} onClick={()=>assign([...managers,''])}>Add manager</button></fieldset>}
 {step===9&&(!documents?<p>{slug?'Separate evidence access required.':'Save and reopen the draft before attaching evidence.'}</p>:<><p>Private custody · saved independently. Uploading never verifies credentials.</p>
 {files.map(x=><article key={x.id}>{x.category} · {x.filename} · V{x.version} · {x.classification} {x.legal_hold?'· Legal hold':''} {x.retain_until?.slice(0,10)}<small>{x.sha256}</small><FileActions id={x.id} revision={version} row={x} can={k=>k==='download'&&can('file-download')} request={body=>call({...body,action:'doctor-files',slug})}/>{can('file-replace')&&<button disabled={busy} onClick={()=>target(x.id)}>New version</button>}</article>)}
 <button disabled={!page} onClick={()=>turn(page-1)}>Previous</button><button disabled={files.length<25} onClick={()=>turn(page+1)}>Next</button>
 {(can('file-upload')||replace)&&<fieldset disabled={busy}>{replace?<button onClick={()=>target('')}>Replacing #{replace} · cancel replacement</button>:<><select value={category} onChange={e=>kind(e.target.value)}>{['Profile photo','Registration','Qualification','Professional evidence'].map(k=><option key={k}>{k}</option>)}</select><select value={classification} onChange={e=>level(e.target.value)}><option>Confidential</option><option>Restricted</option>{can('file-highly-restricted')&&<option>Highly restricted</option>}</select>{can('file-manage')&&<><label>Retain until<input type="date" value={until} onChange={e=>retain(e.target.value)}/></label><label><input type="checkbox" checked={hold} onChange={e=>keep(e.target.checked)}/>Legal hold</label></>}</>}
 <input key={revision} type="file" onChange={e=>pick(e.target.files?.[0])}/><button disabled={!file} onClick={upload}>Upload original</button><button onClick={()=>{pick(undefined);bump(x=>x+1)}}>Clear</button></fieldset>}{busy&&<button onClick={()=>transfer.current?.abort()}>Cancel transfer</button>}</>)}
 {step===11&&<p>{record.onboarding||'Draft'} · Credential review and bilateral hospital confirmation remain independent.</p>}
 {step===12&&<>{Object.entries(fields).map(([k,label])=>p[k]&&<p key={k}><b>{label}</b> · {p[k]}</p>)}<p>{sites.length} proposals · {managers.length} managers</p><p>Outstanding: {missing(p).map(k=>fields[k]).join(', ')||'No required fields missing'}</p>
 {edit&&slug&&can('submit')&&<button disabled={busy||!!missing(p).length} onClick={()=>save(true)}>Submit for review</button>}</>}
 <div className="dr-tools"><button disabled={!step||busy} onClick={()=>go(step-1)}>Back</button><button disabled={step===12||busy} onClick={()=>go(step+1)}>Continue</button>
 {slug&&can('history')&&<button disabled={busy} onClick={()=>void run(async()=>show((await call({op:'history',slug})).rows))}>Revision history</button>}</div>
 {history?.map(r=><details key={r.version}><summary>V{r.version} · {r.event} · {r.employee} · {new Date(r.created_at).toLocaleString()}</summary>{Object.entries(fields).map(([k,v])=><p key={k}>{v}: {r.profile[k]}</p>)}</details>)}
 </section></div></RecordModal>;
}
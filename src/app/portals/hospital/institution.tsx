'use client';
import {useEffect,useState} from 'react';
import {sections,fields,label} from '@/lib/institution';
import {Evidence,externalFiles} from '@/components/portal/support-files';
import {Table,EmptyState,Status,Timeline} from '@/components/portal/ui';
import {Editor,Compare,invoke,display} from './institution-editor';
import {statusLabel} from './navigation';
import type {Portal} from './use-portal';
import type {Row} from './navigation';
import './institution.css';
function Facts({v,keys}:{v:Row;keys:string[]}){
 return <dl className="hi-grid">{keys.map(k=><div key={k}><dt>{label(k)}</dt><dd>{['registration','partnership','listing','status'].includes(k)?statusLabel(v?.[k]):display(v?.[k])}</dd></div>)}</dl>
}
function requestCards(rows:Row[]){const grouped:Record<string,Row[]>={};for(const row of rows)(grouped[String(row.id)]??=[]).push(row);return Object.values(grouped).map(revisions=>revisions.sort((a,b)=>Number(b.rev||0)-Number(a.rev||0))).map(revisions=>({latest:revisions[0],revisions}));}
function Photo({data,row}:{data:Row;row:Row}){
 const [url,set]=useState('');
 useEffect(()=>{const ac=new AbortController(),send=externalFiles(data),ref={ticket:row.id,rev:row.rev};
  async function load(){const f=(await send({...ref,task:'list'},ac.signal)).files[0];if(!f?.mime.startsWith('image/'))return;
   const image=await send({...ref,file:f.id,task:'preview'},ac.signal);if(!ac.signal.aborted)set(`data:${f.mime};base64,${image.data}`)}
  load().catch(()=>{});return()=>ac.abort()},[row.id,row.rev]);
 return url?<img className={row.payload.category==='Logo'?'hi-logo':''} src={url} alt={row.payload.caption}/>:null;
}
function Network({rows,c,query,filter}:{rows:Row[];c:Portal;query:Row;filter:(x:Row)=>void}){
 const [cards,toggle]=useState(true),[term,search]=useState(query.q||'');
 const visible=rows.slice(0,12);
 const open=(x:Row)=><button onClick={()=>c.switchTo(x.membership)}>{x.branch_name||x.name}</button>;
 return <><div className="ep-tools"><input aria-label="Search branches" placeholder="Name or city" value={term} onChange={e=>search(e.target.value)}/><button onClick={()=>filter({...query,q:term,offset:0})}>Search</button>
 <select aria-label="Registration" value={query.status||''} onChange={e=>filter({...query,status:e.target.value,offset:0})}><option value="">All registrations</option>{['registered','draft','submitted','suspended','unknown'].map(x=><option key={x} value={x}>{statusLabel(x)}</option>)}</select>
 <select aria-label="Sort" value={query.sort||'name'} onChange={e=>filter({...query,sort:e.target.value,offset:0})}><option value="name">Name</option><option value="city">City</option></select><button onClick={()=>toggle(!cards)}>{cards?'Table':'Cards'}</button></div>
 {cards&&visible.length?<div className="hi-grid">{visible.map(x=><article key={x.membership}>{open(x)}<Facts v={x} keys={['name','hospital_type','city','address','registration','verified','missing']}/></article>)}</div>:<Table headers={['Branch','City','Registration','Verified','Missing requirements']} rows={visible.map(x=>[open(x),x.city,statusLabel(x.registration),display(x.verified),x.missing])}/>}
 <div className="ep-tools">{query.offset>0&&<button onClick={()=>filter({...query,offset:query.offset-12})}>Previous</button>}{rows.length>12&&<button onClick={()=>filter({...query,offset:(query.offset||0)+12})}>Next</button>}</div></>
}
export default function Institution({c}:{c:Portal}){
 const data=c.data!,s=c.active,test=data.test,preview=s==='preview',group=s==='groups',files=s==='files';
 const [d,set]=useState<Row>(),[seed,edit]=useState<Row>(),[q,filter]=useState<Row>({offset:0,historyOffset:0}),[error,note]=useState(''),[kind,choose]=useState('');
 const retry=()=>{note('');invoke(data,s,'read',q).then(set).catch(e=>{const status=Number((e as {status?:number})?.status);note(status===401?'Your session expired. Sign in again.':status===403?'You do not have access to this hospital section.':status===404?'The selected hospital scope is unavailable.':status===504?'The hospital section timed out.':'The hospital workspace is temporarily unavailable.')})};
 useEffect(()=>{const ac=new AbortController();note('');invoke(data,s,'read',q,ac.signal).then(x=>{if(!ac.signal.aborted)set(x)}).catch(e=>{if(!ac.signal.aborted){const status=Number((e as {status?:number})?.status);note(status===401?'Your session expired. Sign in again.':status===403?'You do not have access to this hospital section.':status===404?'The selected hospital scope is unavailable.':status===504?'The hospital section timed out.':'The hospital workspace is temporarily unavailable.')}});return()=>ac.abort()},[data,q,s]);
 if(!d)return error?<div role="alert"><p>{error}</p><div className="ep-tools">{!error.includes('access')&&!error.includes('expired')&&<button onClick={retry}>Retry</button>}</div></div>:<div role="status" aria-label="Loading register" className="hi-loading"/>;
  const h=d.core,publicProfile:Row=d.publishedProfile&&Object.keys(d.publishedProfile).length?d.publishedProfile:{},previewRecord:Row=preview?{...h,...publicProfile}:h,items:Row[]=d.items,history:Row[]=d.history||[],media:Row[]=d.media||[],approved:Row[]=(d.approved||[]).sort((a:Row,b:Row)=>b.happened.localeCompare(a.happened));
  const historyCards=requestCards(history);
 const can=!preview&&data.scope.rights.includes('propose')&&(!files||test||data.scope.rights.includes('upload')),single=['profile','capacity','international'].includes(s);
 const current:Row={...(test&&single?approved[0]?.payload:{}),...(s==='profile'?h:h[s]||{})};
 if(test&&single&&approved.length)Object.assign(current,approved[0].payload);
 const pct=Math.round(100*fields.profile.filter(k=>h[k]!=null&&h[k]!=='').length/fields.profile.length);
 const stamp=(v:string)=>{try{return new Date(v).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:h.zone||undefined})}catch{return new Date(v).toLocaleString('en-GB')}};
 function start(v:Row={},item?:Row){const before=single?current:v;const values=Object.fromEntries(fields[s].map(k=>[k,String(before[k]??'')]));edit({hospital:h.hospital_id,before:item?.baseline||before,values:{...values,ref:v.ref||'',...item?.payload},item,stamp:d!.stamp})}
 function reload(saved=true){edit(undefined);if(saved)filter({...q})}
 async function withdraw(x:Row){if(!confirm('Withdraw this proposal?'))return;try{await invoke(data,s,'withdraw',{id:x.id,rev:x.rev});reload()}catch{note('Refresh the request before withdrawing.')}}
 const send=externalFiles(data);
  const status=(x:Row)=>x.state==='Submitted'?(x.reviewed?'Under review':x.corrected?'Sent again':'Sent for review'):x.state==='Declined'?(x.feedback==='Withdrawn by author'?'Withdrawn':'Not approved'):x.state==='Correction'?'Changes requested':x.state==='Draft'?'Draft saved':x.state;
  return <div className="hi">
 {preview&&test&&<strong className="hi-test">TEST · PRIVATE SYNTHETIC PREVIEW</strong>}
  <div className="ep-row"><div><small className="ep-path">Hospital Management</small><p>{preview?'Review the private profile view and separate it from pending or unpublished information.':files?'Review approved media and private document submissions.':'Review the current hospital information and propose permitted changes.'}</p></div><div className="ep-tools"><button onClick={()=>filter({...q})}>Refresh</button>{can&&<button className="ep-primary" onClick={()=>start()}>{group?'Add branch':single?'Propose changes':files?'Add media':'Add record'}</button>}</div></div>
 {error&&<div role="alert"><p>{error}</p><div className="ep-tools"><button onClick={retry}>Retry</button></div></div>}
  {(s==='profile'||preview||group)&&<div className="hi-hero">{['Cover','Logo'].map(k=>{const x=media.find(m=>m.payload.category===k);return x?<Photo key={x.id} row={x} data={data}/>:null})}<h2>{previewRecord.name||h.name} · {previewRecord.branch_name||previewRecord.city||h.branch_name||h.city}</h2><small>{previewRecord.hospital_id||h.hospital_id} · {previewRecord.group_name||h.group_name||previewRecord.hospital_type||h.hospital_type}</small>
  {preview?<><p>Private preview · {Object.keys(publicProfile).length?'Approved published facts':'No approved public profile is available'}</p><p>{previewRecord.description||'No approved overview is available.'}</p></>:<><p>Profile fields recorded · {pct}%</p><progress aria-label="Profile fields recorded" max={100} value={pct}/></>}</div>}
 {group&&<Network rows={d.branches} c={c} query={q} filter={filter}/>}
 {s==='profile'&&<article><Facts v={h} keys={['registration','verified','partnership','listing']}/></article>}
  {s==='capacity'&&<div className="ep-notice">Recorded infrastructure only. These figures are not live capacity or availability.</div>}
 {single&&<article><h2>{test&&approved.length?'Practice record':'Current register'}</h2><Facts v={current} keys={fields[s]}/></article>}
  {preview&&<>{Object.keys(publicProfile).length?<article><h2>Approved public profile</h2><Facts v={publicProfile} keys={Object.keys(publicProfile)}/><small>This is the approved profile currently eligible for publication.</small></article>:<article><h2>Private preview</h2><Facts v={h} keys={['address','city','state','country','postal_code','website','description']}/><small>No approved public profile exists yet. This private preview does not publish or approve these register values.</small></article>}
 {d.doctors?.length>0&&<Table headers={['Published doctors','Designation','Department']} rows={d.doctors.map((x:Row)=>[x.name,x.designation,x.department])}/>}
  {!preview&&<article><h2>Location & website</h2><Facts v={previewRecord} keys={['address','city','state','country','postal_code','website']}/><small>Private register preview. Pending proposals are not presented as published information.</small></article>}
 <div className="hi-grid">{['capacity','international'].map(k=><article key={k}><h2>{sections[k]}</h2><Facts v={h[k]} keys={fields[k].filter(f=>h[k]?.[f]!=null&&h[k][f]!==''&&!['coordinators','source','phone','email','whatsapp'].includes(f))}/></article>)}</div>
 {(h.clinical||[]).map((x:Row,i:number)=><article key={i}><Facts v={x} keys={['department','specialty','services']}/></article>)}
 <div className="hi-grid">{media.filter(m=>!['Cover','Logo'].includes(m.payload.category)).slice(0,6).map(m=><Photo key={m.id} row={m} data={data}/>)}</div><p>Proposed sections · not public: {d.pending?.map((k:string)=>sections[k]).join(', ')||'None'}</p><h2>Current verified credentials</h2></>}
 {s==='clinical'&&<p>Catalogue specialties · {h.specialties?.join(', ')||'None recorded'}</p>}
 <div className="hi-grid">{items.map((x,i)=><article key={x.ref||i}><Facts v={x} keys={Object.keys(x).filter(k=>!['ref','version','revision'].includes(k)&&(!preview||x[k]!=null))}/>{can&&!single&&!group&&<button onClick={()=>start({...x,ref:x.ref||String(i+1)})}>Propose correction</button>}</article>)}</div>
  {!items.length&&!single&&!group&&!files&&<EmptyState title="No current records in this section">There are no authorized records to display for this hospital scope.</EmptyState>}
 {files&&<><div className="ep-tools">{['All','Gallery','Documents'].map(k=><button key={k} onClick={()=>choose(k)}>{k}</button>)}</div>
  {!media.length&&<EmptyState title="No approved media yet">Approved photos and documents will appear here after the authorized review process.</EmptyState>}<div className="hi-grid">{media.filter(x=>!kind||kind==='All'||(kind==='Documents')===['Brochure','General document'].includes(x.payload.category)).map((x,i)=><article key={x.id}>{i<6&&!['Brochure','General document'].includes(x.payload.category)&&<Photo data={data} row={x}/>}<div className="ep-row"><h3>{x.payload.caption}</h3><Status>{x.payload.category}</Status></div><p>{stamp(x.happened)}</p><p>{x.payload.description}</p><Evidence send={send} ticket={x.id} rev={x.rev}/>{can&&<button onClick={()=>start({...x.payload,action:'Replace',ref:x.payload.ref||x.id})}>Replace or remove</button>}</article>)}</div></>}
 {!files&&!preview&&approved.length>0&&<><h2>{test?'TEST · Approved practice proposals':group?'Approved intake · registration separate':'Approved proposals · Register shown separately'}</h2>
 {approved.map(x=><details key={x.id}><summary>{x.payload.branch_name||x.payload.department||x.payload.name||x.payload.issuer||sections[s]} · {stamp(x.happened)}</summary><Facts v={x.payload} keys={fields[s].filter(k=>x.payload[k])}/>{can&&!single&&(group||test)&&<button onClick={()=>start({...x.payload,ref:x.payload.ref||x.id})}>Propose amendment</button>}</details>)}</>}
  {!preview&&<><h2>My changes & decisions</h2>{!historyCards.length&&<p>No proposals in this section.</p>}
  {historyCards.slice(0,20).map(({latest:x,revisions})=><details key={x.id} open={x.state==='Correction'}><summary>{status(x)} · {x.payload?.subject||sections[s]} · {revisions.length} revision{revisions.length===1?'':'s'} · {stamp(x.happened)}</summary><p>{x.feedback}</p>
  <Compare section={s} values={x.payload} before={x.baseline}/><Evidence send={send} ticket={x.id} rev={x.rev}/>
  {can&&<div className="ep-tools">{['Correction','Draft'].includes(x.state)&&<button onClick={()=>{if(x.baseline?.stamp===d.stamp)start({},x);else if(confirm('Register changed. Start a new proposal using the latest information instead?'))start()}}>Resume {x.state==='Draft'?'draft':'correction'}</button>}{(x.state==='Correction'||x.state==='Submitted'&&!x.reviewed)&&<button onClick={()=>withdraw(x)}>Withdraw</button>}</div>}
  <details><summary>Revision history</summary>{revisions.map((revision:Row)=><div key={revision.id+revision.rev}><Timeline items={[{title:`Revision ${revision.rev} · ${status(revision)}`,date:revision.happened,note:revision.feedback}]}/><Compare section={s} values={revision.payload} before={revision.baseline}/><Evidence send={send} ticket={revision.id} rev={revision.rev}/></div>)}</details></details>)}
 <div className="ep-tools">{q.historyOffset>0&&<button onClick={()=>filter({...q,historyOffset:q.historyOffset-20})}>Newer revisions</button>}{history.length>20&&<button onClick={()=>filter({...q,historyOffset:q.historyOffset+20})}>Older revisions</button>}</div></>}
 {seed&&<Editor seed={seed} section={s} data={data} exit={reload}/>}
 </div>
}

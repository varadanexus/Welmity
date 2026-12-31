'use client';
import {useEffect,useRef,useState} from 'react';
import {deferred,forms,label,pages} from '@/lib/partner';
type Row=Record<string,any>;
const titles:Record<string,string>={...pages,registration:'Hospital registration'};
const show=(v:any):string=>v==null||v===''?'—':Array.isArray(v)?v.map(show).join(', '):typeof v==='boolean'?v?'Yes':'No':typeof v==='object'?Object.entries(v).map(([k,x])=>label(k)+': '+show(x)).join('\n'):String(v);
function Facts({row}:{row:Row}){return <dl>{Object.entries(row).filter(([k])=>!['slug','sha256'].includes(k)).map(([k,v])=><div key={k}><dt>{label(k)}</dt><dd>{show(v)}</dd></div>)}</dl>}
function download(blob:Blob,name:string,preview=false){const a=document.createElement('a');a.href=URL.createObjectURL(blob);if(preview){a.target='_blank';a.rel='noopener noreferrer'}else a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
async function upload(file:File){
 if(!file?.size||file.size>524288)throw Error('Choose a PDF up to 512 KiB.');
 const bytes=new Uint8Array(await file.arrayBuffer()),hash=await crypto.subtle.digest('SHA-256',bytes);
 let str='';for(const n of bytes)str+=String.fromCharCode(n);
 return {size:file.size,data:btoa(str),digest:Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')};
}
const hints:Record<string,string>={authority:'I confirm I am authorized to represent this hospital.',country:'Country · two-letter code',doctor:'Existing doctor · use search above',request:'Access request · add, change or remove',responsibility:'Requested responsibilities and reason',appointment:'Appointment type and proposed dates',schedule:'Consultation days, hours and time zone',professional_email:'New doctor work email',website:'Website · HTTPS (optional)'};
function allowed(p:string,g:Row){
 if(!g)return ['registration','account'].includes(p);
 if(!g.site&&!['dashboard','account','groups','users'].includes(p))return false;
 if(['profile','clinical','capacity','international','credentials'].includes(p))return g.rights.includes('profile');
 return !['users','files','contracts','reports','doctors'].includes(p)||g.rights.includes(p);
}
export default function Connect(){
 const [d,set]=useState<Row|null>(null),[busy,wait]=useState(false),[msg,note]=useState(''),[app,apply]=useState(false),[ticket,challenge]=useState(''),[values,edit]=useState<Row>({}),[item,pick]=useState<Row>({}),[q,search]=useState(''),[paper,view]=useState('');
 const active=useRef(false),dirty=useRef(false),last=useRef(0),file=useRef<HTMLInputElement>(null);
 const p=d?.page??'dashboard',g=d?.scope,rights:string[]=g?.rights??[],offset=d?.offset??0;
 function reset(){set(null);edit({});pick({});challenge('');view('');search('');dirty.current=false}
 function start(row:Row,base?:Row){pick(row);edit({...base,...row.payload});dirty.current=false}
 async function run(op:string,extra:Row={},silent=false){
  if(active.current)return;
  if(['read','logout','everywhere'].includes(op)&&dirty.current&&!extra.q&&!confirm('Discard unsaved changes?'))return;
  active.current=true;if(!silent)wait(true);note('');
  try{
   const request=async(body:Row)=>{
    const res=await fetch('/api/partner-connect',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(body)});
    if(res.status===401){reset();if(silent)return;throw Error('Sign in to continue.')}
    const data=await res.json();if(!res.ok)throw Error(data.error||'Request unavailable.');return data;
   };
   const doc=op==='submit'&&p==='files'?await upload(file.current?.files?.[0] as File):{};
   let r=await request({op,page:p,binding:d?.binding,membership:g?.id,...extra,...doc});if(!r)return;
   if(op==='issue'){challenge(r.ticket);note('If eligible, check your email. Codes expire after ten minutes.');return}
   if(op==='verify'){challenge('');r=await request({op:'resume',page:'dashboard'})}
   if(['logout','everywhere'].includes(op)){reset();return}
   if(op==='agreement'){view(r.text);return}
   if(op==='file'){download(new Blob([Uint8Array.from(atob(r.data),x=>x.charCodeAt(0))],{type:'application/pdf'}),'submission.pdf',extra.preview);return}
   if(silent&&dirty.current)return;
   const same=d&&r.page===p&&g?.id===r.scope?.id;
   set({...r,offset:extra.offset??0});last.current=Date.now();
   if(same&&extra.q)return;
   view('');search('');start(r.requests?.find((x:Row)=>x.area===r.page&&['Correction','Draft'].includes(x.state))??{},r.current??(r.page==='registration'?{country:'IN'}:{}));
   if(file.current)file.current.value='';
   if(r.saved)note(op==='save'?'Draft saved.':'Submitted for WELMITY review. No approval or publication implied.');
   if(op==='settings')note('Account updated.');
  }catch(e){note(e instanceof Error?e.message:'Request interrupted. Check status before retrying.')}
  finally{active.current=false;wait(false)}
 }
 useEffect(()=>{apply(location.hash==='#register');void run('resume',{},true)},[]);
 useEffect(()=>{
  if(!d)return;
  const refresh=()=>{if(!dirty.current&&Date.now()-last.current>60000)void run('read',{offset},true)};
  const leave=(e:BeforeUnloadEvent)=>{if(dirty.current){e.preventDefault();e.returnValue=true}};
  const timer=setTimeout(()=>{reset();note('Sign in again to continue.')},1800000);
  window.addEventListener('focus',refresh);window.addEventListener('beforeunload',leave);
  return()=>{clearTimeout(timer);window.removeEventListener('focus',refresh);window.removeEventListener('beforeunload',leave)};
 },[d]);
 const change=(k:string,v:string)=>{dirty.current=true;edit({...values,[k]:v})};
 const requirements:Record<string,string>={profile:'propose',doctors:'invite',users:'manage',files:'upload'};
 const editable=forms[p]&&(!requirements[p]||g?.site&&rights.includes(requirements[p]));
 const send=(op:string)=>run(op,{values,id:item.id,rev:item.rev,version:d?.current?.version,revision:d?.current?.revision});
 return <div className="pc"><header><div><strong>WELMITY</strong><span>Partner Connect</span></div>{d&&<div>{d.display||d.email} <button onClick={()=>run('logout')}>Sign out</button></div>}</header><div role="status">{msg}</div>
 {!d?<main className="guest"><div className="intro"><strong>HOSPITAL NETWORK</strong><h1>One place for your hospital and WELMITY.</h1><p>Manage your branch information, follow requests and review agreements securely.</p><p>New here? Registration is completely free. Account access is granted separately by WELMITY.</p><button onClick={()=>{challenge('');apply(!app);note('')}}>{app?'Hospital sign in':'Partner with WELMITY →'}</button></div>
 <form key={String(app)+ticket} onSubmit={e=>{e.preventDefault();void run(ticket?'verify':'issue',{...Object.fromEntries(new FormData(e.currentTarget)),mode:app?'applicant':'representative',ticket})}}><h2>{app?'Free registration & tracking':'Hospital sign in'}</h2><p>{app?'Verify your work email to start or resume an application.':'Use your individual WELMITY-issued key and email code.'}</p>{ticket?<label>Email code<input name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"/></label>:<><label>Work email<input required type="email" name="email" autoComplete="username"/></label>{!app&&<label>Access key<input required type="password" name="secret" autoComplete="current-password"/></label>}</>}<button className="primary" disabled={busy}>{ticket?'Verify and continue':'Send verification code'}</button>{ticket&&<button type="button" onClick={()=>challenge('')}>Start over</button>}<p><small>Never share codes or submit patient information.</small></p></form></main>:
 <main><div>{g&&<label>Authorized scope<select value={g.id} onChange={e=>run('read',{page:'dashboard',membership:e.target.value})}>{d.scopes.map((s:Row)=><option key={s.id} value={s.id}>{[s.name,s.branch_name,s.organization_name].filter(Boolean).join(' · ')}</option>)}</select></label>}
 <nav>{Object.entries(titles).filter(([k])=>allowed(k,g)).map(([k,t])=><button disabled={busy} key={k} aria-current={p===k} onClick={()=>run('read',{page:k})}>{t}</button>)}</nav>{g&&<details><summary>Future services</summary>{Object.values(deferred).map(x=><p key={x}>{x} · Not active</p>)}</details>}</div>
 <section><small>{g?.name||g?.organization_name||'Applicant'} · {g?.branch_name||d.email}</small><h1>{titles[p]}</h1>
 {d.overview&&<article><Facts row={d.overview}/></article>}
 {g&&['dashboard','groups'].includes(p)&&<article><h2>My authorized locations</h2>{d.scopes.map((s:Row)=><button key={s.id} onClick={()=>run('read',{membership:s.id,page:'dashboard'})}>{s.name||s.organization_name} {s.branch_name}</button>)}<p>Organization access does not include branch data without a separate grant.</p></article>}
 {p==='preview'&&<article><h2>Current public version</h2>{d.published?<Facts row={d.published}/>:<p>No released profile.</p>}</article>}
 {p==='account'&&<form onSubmit={e=>{e.preventDefault();void run('settings',{display:new FormData(e.currentTarget).get('display')})}}><Facts row={{email:d.email,access:d.mode,permissions:rights,expires:g?.expires_at}}/><label>Display name<input name="display" maxLength={90} defaultValue={d.display}/></label><button>Save</button><button type="button" onClick={()=>run('everywhere')}>Sign out all sessions</button><p>Sessions end after 30 minutes idle or 8 hours. Contact WELMITY to replace a lost key.</p></form>}
 {['current','details','links','affiliations','credentials','agreements','members','activity'].filter(k=>k in d).map(k=><article key={k}><h2>{label(k)}</h2>{!d[k]?<p>No records in this scope.</p>:(Array.isArray(d[k])?d[k]:[d[k]]).map((row:Row,i:number)=><div key={i}><Facts row={row}/>{k==='agreements'&&rights.includes('files')&&<button onClick={()=>run('agreement',{page:'contracts',reference:row.reference,rev:row.revision})}>Review executed text & terms</button>}</div>)}</article>)}
 {paper&&<article><button onClick={()=>view('')}>Close</button><button onClick={()=>download(new Blob([paper],{type:'text/plain'}),'agreement.txt')}>Download text</button><pre>{paper}</pre></article>}
 {p==='contact'&&<p>Requests go to WELMITY for routing to your relationship manager. Do not include patient details.</p>}
 {p==='doctors'&&editable&&<form onSubmit={e=>{e.preventDefault();void run('read',{q})}}><h2>Find an eligible doctor</h2><input required minLength={3} placeholder="At least three characters" value={q} onChange={e=>search(e.target.value)}/><button>Search</button>{d.matches?.map((x:Row)=><button type="button" key={x.slug} onClick={()=>change('doctor',x.slug)}>{x.name} · {x.city}</button>)}<p>Choose a match or request a new doctor invitation. EMS checks identity and coordinates confirmation. No appointment is created here.</p></form>}
 {d.requests&&<article><h2>Requests & notifications</h2>{d.requests.map((x:Row)=><details key={x.id} open={x.state==='Correction'}><summary>{label(x.area)} · {x.state} · R{x.rev}</summary><small>{x.id} · {new Date(x.happened).toLocaleString()}</small>{x.feedback&&<p className="notice">{x.feedback}</p>}{x.payload&&<Facts row={x.payload}/>}{x.baseline&&<><h3>Previous version</h3><Facts row={x.baseline}/></>}{x.payload&&['Draft','Correction'].includes(x.state)&&<button onClick={()=>{if(!dirty.current||confirm('Discard unsaved edits?'))start(x,d.current)}}>Resume</button>}{p==='files'&&x.file_revision&&[true,false].map(preview=><button key={String(preview)} onClick={()=>run('file',{id:x.id,rev:x.file_revision,preview})}>{preview?'Preview':'Download'} PDF</button>)}</details>)}</article>}
 {['dashboard','reports','registration'].includes(p)&&<p>{!d.requests&&'No recent requests in this scope.'} {offset>0&&<button onClick={()=>run('read',{offset:offset-25})}>Previous</button>}{d.requests?.length===25&&<button onClick={()=>run('read',{offset:offset+25})}>Next</button>}</p>}
 {editable&&<form onSubmit={e=>{e.preventDefault();void send('submit')}}><h2>{item.id?`${item.state} · R${item.rev}`:p==='registration'?'Free application':p==='profile'?'Propose changes':p==='files'?'Submit a private PDF':'New request'}</h2><p>No patient data. WELMITY reviews all submissions separately from verification, execution and publication.</p>
 {forms[p].map((k,i)=><div key={k}>{p==='registration'&&[0,3,12].includes(i)&&<h3>{i===0?'1 · Representative':i===3?'2 · Hospital and branch':'3 · Authority'}</h3>}<label>{hints[k]||label(k)}{k==='authority'?<input type="checkbox" checked={values[k]==='Confirmed'} onChange={e=>change(k,e.target.checked?'Confirmed':'')}/>:['description','message','schedule','responsibility'].includes(k)?<textarea rows={4} value={values[k]??''} onChange={e=>change(k,e.target.value)}/>:<input type={k==='renewal_date'?'date':'text'} readOnly={k==='doctor'} value={values[k]??''} onChange={e=>change(k,e.target.value)}/>}</label>{k==='doctor'&&values[k]&&<button type="button" onClick={()=>change(k,'')}>Use new doctor handoff</button>}</div>)}
 {p==='files'?<label>PDF · up to 512 KiB<input required type="file" accept="application/pdf" ref={file} onChange={()=>dirty.current=true}/></label>:<button disabled={busy} type="button" onClick={()=>send('save')}>Save draft</button>}<button disabled={busy} className="primary">Submit for review</button></form>}
 </section></main>}</div>
}
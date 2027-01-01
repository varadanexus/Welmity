'use client';
import {useEffect,useRef,useState} from 'react';
import {IdentityMark,Fields,Ticket,RegisterDialog} from '@/components/portal/register';
import {sections} from '@/lib/institution';
import {label} from '@/lib/partner';
type Row=Record<string,any>;
const date=(v:string)=>new Date(v).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'});
const category=(s:string)=>sections[s.replace(/^Hospital:/,'')]||label(s);
const categories=['registration','profile','doctors','users','files','contact',...Object.keys(sections).filter(s=>s!=='preview').map(s=>'Hospital:'+s)];
function Counters({x}:{x:Row}){
 return <Fields items={{Total:x.total,'EMS action':<strong className="rg-action">{x.pending}</strong>,'Hospital correction':x.correction,Completed:x.completed,Declined:x.declined,'Latest activity':date(x.happened)}}/>;
}
function identity(x:Row){return [x.test?'TEST':null,x.hospital_reference||'Registration application',x.branch_name,x.city].filter(Boolean).join(' · ')}
export function Hospitals({rows,open}:{rows:Row[];open:(x:Row)=>void}){
 return <div className="rg-list">{rows.map(x=><article className="rg-card rg-link" key={x.bucket}>
  <div className="rg-head"><IdentityMark name={x.name} src={x.logo}/><div><h3>{x.name}</h3><small>{identity(x)}</small></div><b className="rg-state">{x.hits} matching</b></div>
  <Counters x={x}/><button className="rg-open" onClick={()=>open(x)} aria-label={'View requests for '+x.name}>View Requests →</button>
 </article>)}</div>;
}
type Props={site:Row;read:(params:Row,signal?:AbortSignal)=>Promise<Row>;open:(id:string)=>void;close:()=>void;busy:boolean;message:string;revision:number;denied:()=>void};
export function HospitalTickets({site,read,open,close,busy,message,revision,denied}:Props){
 const [query,apply]=useState<Row>({offset:0}),[data,set]=useState<Row>(),[error,fail]=useState(''),[loading,load]=useState(true);
 const top=useRef<HTMLDivElement>(null),version=useRef(revision);
 useEffect(()=>{
  const ac=new AbortController();fail('');load(true);
  const refresh=version.current!==revision;version.current=revision;
  read({op:'requests',register:'hospitals',bucket:site.bucket,...query},ac.signal).then(r=>{
   if(ac.signal.aborted)return;
   if(!Array.isArray(r.tickets))throw Error('Incomplete ticket register.');
   if(query.offset&&!r.tickets.length){apply({...query,offset:query.offset-12});return}
   set(r);if(!refresh)top.current?.closest('.wf-panel')?.scrollTo(0,0);
  }).catch(e=>{if(!ac.signal.aborted){if([401,403].includes(e?.status))denied();else fail('Unable to retrieve tickets.')}}).finally(()=>{if(!ac.signal.aborted)load(false)});
  return()=>ac.abort();
 },[site.bucket,query,revision]);
 const x=data?.rows?.[0]||site;
 return <RegisterDialog title={x.name} caption={identity(x)} busy={busy} close={close} footer={<>
  <button disabled={loading||!query.offset} onClick={()=>apply({...query,offset:query.offset-12})}>Previous</button>Page {1+query.offset/12}
  <button disabled={loading||!data?.hasNext||query.offset+12>10000} onClick={()=>apply({...query,offset:query.offset+12})}>Next</button></>}>
  <div ref={top}><Counters x={x}/></div>
  <form className="rg-tools" onSubmit={e=>{e.preventDefault();apply({...Object.fromEntries(new FormData(e.currentTarget)),offset:0})}}>
   <label>Search<input name="q" type="search" maxLength={100} placeholder="Subject, requester or ID"/></label>
   <label>Status<select name="filter"><option value="">All non-draft</option>{['Submitted','Correction','Approved','Declined'].map(k=><option key={k}>{k}</option>)}</select></label>
   <label>Category<select name="section"><option value="">All categories</option>{categories.map(k=><option key={k} value={k}>{category(k)}</option>)}</select></label>
   <label>Activity<select name="sort"><option value="latest">Latest first</option><option value="oldest">Oldest first</option></select></label>
   <button disabled={loading}>Apply</button><button type="reset" onClick={()=>apply({offset:0})}>Clear</button>
  </form>
  {error?<div role="alert" className="rg-error">{error} <button onClick={()=>apply({...query})}>Retry</button></div>:<>
   <div role="status">{busy||loading?'Updating register…':message}</div>
   {!loading&&!data?.tickets.length&&<p>No requests match these filters.</p>}
   <div className="rg-list">{data?.tickets.map((t:Row)=><Ticket key={t.id} title={t.subject||category(t.area)} category={category(t.area)} state={t.state} action="View Request" open={()=>{if(!loading)open(t.id)}}>
    <Fields items={{Request:t.id,Branch:t.branch_name||x.city,Requester:t.email,Revision:t.rev,'Latest activity':date(t.happened)}}/>
    {t.state==='Submitted'?<strong className="rg-action">EMS action required</strong>:t.state==='Correction'?<strong>Awaiting hospital correction</strong>:null}
   </Ticket>)}</div></>}
 </RegisterDialog>;
}
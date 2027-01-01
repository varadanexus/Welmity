'use client';
import {useEffect,useRef,useState} from 'react';
import {gateway,registration} from '@/lib/external-portals';
import {navigation,type Row} from './navigation';
import {sections} from '@/lib/institution';
import {useAttachments} from './attachments';
import {portalLocation,setPortalLocation} from '@/components/portal/location';
type Upload=(file:File)=>Promise<Row>;
type Download=(blob:Blob,name:string,preview?:boolean)=>void;
type Draft={values:Row;item:Row;file?:File;dirty:boolean;version?:number;revision?:number;requestKey?:string};
export function usePortal(upload:Upload,download:Download){
 const [data,set]=useState<Row|null>(null),[active,select]=useState('dashboard'),[busy,wait]=useState(false),[loading,load]=useState(true),[blocked,block]=useState(false);
 const [error,fail]=useState(''),[notice,note]=useState(''),[paper,view]=useState(''),[alerts,count]=useState<number>(),[timeline,historyRows]=useState<Row[]|null>(null);
 const [drafts,stash]=useState<Record<string,Draft>>({}),[query,filter]=useState<Row>({});
 const prefs=useRef(new Map<string,Row>()),positions=useRef(new Map<string,number>()),cache=useRef(new Map<string,{at:number;row:Row}>());
 const flight=useRef<{key:string;ac:AbortController}|null>(null),writing=useRef(false),last=useRef(0),back=useRef<()=>void>(()=>{});
 const scope=data?.scope,base=`${data?.binding}:${scope?.id}:`,draftKey=base+data?.page,draft=drafts[draftKey];
 const attachments=useAttachments(data,draftKey,draft?.item,()=>run('save',{},true));
 const dirty=attachments.uploading||Object.values(drafts).some(x=>x.dirty);
 function clear(){flight.current?.ac.abort();cache.current.clear();stash({});view('');historyRows(null);set(null);location.replace(gateway('hospital'))}
 function start(item:Row={}){
  if(attachments.batch.pending){attachments.patch({hidden:false});return}
  if(draft?.dirty&&!confirm('Discard the unsaved changes in this form?'))return;
  attachments.reset();
  note('');fail('');stash({...drafts,[draftKey]:{requestKey:crypto.randomUUID(),item,values:{...(data?.page==='registration'?{country:'IN'}:{}),...data?.current,...item.payload},dirty:false,version:item.baseline?.version??data?.current?.version,revision:item.baseline?.revision??data?.current?.revision}});
 }
 function close(){attachments.reset();const next={...drafts};delete next[draftKey];stash(next)}
 function editName(display:string){stash({...drafts,[draftKey]:{item:{},values:{display},dirty:true}})}
 function change(values:Row,file?:File){fail('');if(draft)stash({...drafts,[draftKey]:{...draft,dirty:true,values:{...draft.values,...values},file:file||draft.file}})}
 async function request(body:Row,signal:AbortSignal){
  const response=await fetch('/api/partner-connect',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(body),signal});
  if(signal.aborted)throw Error('Cancelled');
  if(response.status===401){clear();throw Error('Please sign in again.')}
  const row=await response.json();if(!response.ok)throw Error(row.error||'Access unavailable.');return row as Row;
 }
 function commit(row:Row,id:string,params:Row,restore:boolean){
  const newBase=`${row.binding}:${row.scope?.id}:`;
  if(newBase!==base||row.scope?.rights?.join()!==scope?.rights?.join()){cache.current.clear();count(undefined)}
  if(row.metrics&&!row.metrics.more)count(row.metrics.corrections);
  set(row);select(id);filter(params);block(false);load(false);prefs.current.set(newBase+id,params);
  if(restore)requestAnimationFrame(()=>window.scrollTo({top:positions.current.get(newBase+id)||0,behavior:'instant'}));
 }
 async function read(id:string,params:Row={},membership?:string,force=false,silent=false,pop=false){
  if(writing.current)return;
  const first=!data||pop||!!membership,entry=scope?navigation(scope).flatMap(s=>s.items).find(i=>i.id===id):null;
  if(!first&&(scope?(!entry||entry.reason):!['account','registration'].includes(id)))return;
  // Branch registers load their own records via institution. The legacy files
  // page is a separate document service, not a prerequisite for that read.
  const register=!!scope?.site&&!membership&&Object.hasOwn(sections,id);
  const page=first||register?'account':entry?.page||id;
  const body={...(register?{}:params),op:first?'resume':'read',destination:first?id:undefined,page,doctorView:id,membership:first?membership:scope?.id,binding:data?.binding};
  const key=JSON.stringify([id,body]);
  if(flight.current?.key===key&&!flight.current.ac.signal.aborted)return;
  flight.current?.ac.abort();const ac=new AbortController();flight.current={key,ac};
  if(!silent){positions.current.set(base+active,window.scrollY);view('');historyRows(null);note('');fail('');load(true)}
  try{
   const cached=cache.current.get(key),reuse=!register&&!force&&!first&&!membership&&cached&&Date.now()-cached.at<15000;
   const r=reuse?cached!.row:await request(body,ac.signal);
   if(ac.signal.aborted)return;
   if(!reuse)last.current=Date.now();
   if(first&&data&&r.binding!==data.binding){location.reload();return}
   if(register&&!first){
    const allowed=r.scope?.site&&r.scope.id===scope?.id&&navigation(r.scope).some(s=>s.items.some(i=>i.id===id&&!i.reason));
    if(!allowed){cache.current.clear();block(true);load(false);fail('Hospital access changed. Refresh your workspace.');return}
   }
   if(!register&&!first&&!membership&&r.scope?.id===scope?.id&&page!=='account'&&!params.history){
    if(cache.current.size>=8)cache.current.delete(cache.current.keys().next().value!);
    cache.current.set(key,{row:r,at:reuse?cached!.at:last.current});
   }
   if(params.history){historyRows(r.timeline||[]);load(false);return}
   if(silent)note('');
   if(!draft)fail('');
   const next=first?r.destination:id,restored=next===id&&(!membership||membership===r.scope?.id)?params:{};
   if(!next||r.scope&&!navigation(r.scope).some(s=>s.items.some(i=>i.id===next&&!i.reason)))throw Error('Access changed. Reload this workspace.');
   if(!silent)setPortalLocation(next,r.scope?.id,restored,!data||pop);
   commit(r,next,restored,!silent&&(active!==next||!!membership));
  }catch(e){if(!ac.signal.aborted){cache.current.clear();load(false);block(silent||pop);fail(e instanceof Error?e.message:'Unable to load this page.')}}
  finally{if(flight.current?.ac===ac)flight.current=null}
 }
 const go=(id:string,params?:Row)=>read(id,params||prefs.current.get(base+id)||{});
 const restoreRoute=()=>{const r=portalLocation();return read(r.id,r.query,r.membership,true,false,true)};
 const retry=()=>!data||blocked?restoreRoute():read(active,query,undefined,true);
 const switchTo=(id:string)=>read(active,{},id,true);
 useEffect(()=>{back.current=()=>{
  if(writing.current||document.querySelector('dialog[open]')&&!confirm('Leave this view? Unsaved changes may be lost.')){setPortalLocation(active,scope?.id,query,true);return}
  void restoreRoute();
 }});
 async function run(op:string,extra:Row={},keep=false):Promise<Row|undefined>{
  if(writing.current||!data)return;
  const leaving=['logout','everywhere'].includes(op);
  if(leaving&&(dirty||op==='everywhere')&&!confirm('Sign out and discard any unsaved edits?'))return;
  writing.current=true;flight.current?.ac.abort();const ac=new AbortController();flight.current={key:'mutation',ac};wait(true);load(false);note('');fail('');
  try{
   const submission=op==='submit'||op==='save';
   if(op==='submit'&&data.page==='contact'){
    if(attachments.blocked)throw Error('Resolve incomplete uploads before submitting.');
    extra.manifest=attachments.batch.files.map(f=>f.id);
   }
   const doc=op==='submit'&&data.page==='files'?await upload(draft?.file as File):{};
   const r=await request({op,page:data.page,doctorView:active,practiceDoctors:scope?.practiceDoctors===true,binding:data.binding,membership:scope?.id,...extra,...doc,...(submission?{requestKey:draft.requestKey,values:{...draft.values,schedule_context:undefined,...(draft.values.changes?{proposal:undefined}:{})},id:draft.item.id,rev:draft.item.rev,version:draft.version,revision:draft.revision}:{})},ac.signal);
   if(ac.signal.aborted)return;
   if(leaving){clear();return}
   last.current=Date.now();
   if(op==='agreement'){view(r.text);return}
   if(op==='file'){download(new Blob([Uint8Array.from(atob(r.data),x=>x.charCodeAt(0))],{type:'application/pdf'}),'submission.pdf',extra.preview);return}
   cache.current.clear();
   if(keep){
    const item=r.requests?.find((x:Row)=>x.id===r.saved)??(r.saved?{id:r.saved,rev:(draft.item.rev||0)+1,state:'Draft'}:null);
    if(!item)throw Error('Check My submissions before retrying.');
    stash(prev=>({...prev,[draftKey]:{...prev[draftKey],item:{...draft.item,...item,feedback:item.feedback||draft.item.feedback},dirty:false}}));return item as Row;
   }
   if(submission||op==='settings')close();commit(r,active,{},false);
   note(op==='settings'?'Profile saved.':op==='save'?'Draft saved.':'Submitted for WELMITY review. No approval or publication is implied.');
   if(Object.keys(query).length){writing.current=false;await read(active,query,undefined,true,true)}
  }catch(e){if(!ac.signal.aborted)fail(e instanceof Error?e.message:'Request interrupted. Check its status before retrying.')}
  finally{if(flight.current?.ac===ac)flight.current=null;writing.current=false;wait(false)}
 }
 useEffect(()=>{
  if(location.hash==='#register'){location.replace(registration);return}
  void restoreRoute();
  const pop=()=>back.current();window.addEventListener('popstate',pop);
  const restore=(e:PageTransitionEvent)=>{if(e.persisted)location.reload()};window.addEventListener('pageshow',restore);
  return()=>{flight.current?.ac.abort();window.removeEventListener('pageshow',restore);window.removeEventListener('popstate',pop)};
 },[]);
 useEffect(()=>{
  if(!data)return;
  const refresh=()=>{if(!flight.current&&Date.now()-last.current>(data.test&&data.page==='doctors'?15000:60000))void read(active,query,undefined,true,true)};
  const leave=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue=true}};
  const timer=setTimeout(clear,Math.max(0,Math.min(last.current+1800000,scope?.expires_at?Date.parse(scope.expires_at):Infinity)-Date.now()));
  window.addEventListener('focus',refresh);window.addEventListener('beforeunload',leave);
  return()=>{clearTimeout(timer);window.removeEventListener('focus',refresh);window.removeEventListener('beforeunload',leave)};
 },[data,active,query,dirty]);
 const [historyId,identify]=useState('');
 return {attachments,data,active,go,run,busy,error,notice,paper,view,alerts,loading,blocked,retry,switchTo,draft,start,close,change,editName,query,timeline,historyRows,historyId,history:(id:string,historyRev:number)=>{identify(id);return read(active,{...query,history:id,historyRev},undefined,true,true)}};
}
export type Portal=ReturnType<typeof usePortal>;
'use client';
import {useState,useEffect,useRef,useMemo} from 'react';
import {emptyLetter,purposes,renderLetter,sections,type Section,type Letter,type FilePart} from '../../lib/admin/outbound';
import {hostedDocument} from '../../lib/admin/outbound';
import {Attachment,driveCopy,Editor,SplitComposer} from './composer-kit';
import ZohoDrivePicker from './zoho-drive-picker';
import {Chips} from './mail-compose';
import {permitsCommunication,type CommunicationAction} from '../../lib/admin/communication-access';
import type {CommandActor} from './command-navigation';
import './outbound.css';
import {CampaignTable,Contacts,Dialog} from './campaign-desk';
import {takeOutreach} from './outreach-transfer';
import {senderName} from '../../lib/admin/outbound';

type Row=Record<string,any>;
type Data=Row&{boxes:Row[];options?:Row[];items?:Row[];templates?:Row[];contacts?:Row[];actions:string[];stats?:Row[];events?:Row[]};
const stamp=(s:string)=>s?new Date(s).toLocaleString():'—';
const labels:Record<string,string>={accepted:'Submitted',submitted:'Submitted',pending_approval:'Pending approval',draft:'Draft',sent:'Sent',delivered:'Delivered',failed:'Failed',unknown:'Unknown',approved:'Approved',sending:'Submitting',zoho_status:'Provider status updated'};
const outcomeLabel=(state:string)=>state==='topic_unresolved'?'Topic unresolved · not submitted':state==='blocked'?'Blocked':state==='syncing'?'Synchronizing Zoho audience':labels[state]||state;
function providerNote(note:string){
 return note==='Zoho did not confirm the topic update. No automatic re-subscription.'?'Zoho returned code 0 but topic membership was not verified. Check the contact’s selected topic in Zoho. No request repeated.':note;
}
function queueTiming(x:Row,data:Data){
 if(x.state!=='queued'||!x.next_due)return '';
 if(!data.health.worker)return 'Worker heartbeat overdue. Check Campaigns settings and the production scheduler.';
 if(!data.health.active)return 'Processing inactive. Check suspension, authorization and limits in Campaigns settings.';
 const due=Date.parse(x.next_due),now=Date.now(),tick=300000;
 const next=Math.ceil(Math.max(now,due)/tick)*tick;
 return `${due<=now?'Eligible now':`Eligible ${stamp(x.next_due)}`} · Next scheduled check ≈ ${stamp(new Date(next).toISOString())}`;
}
const pending=new Map<string,Promise<Data>>();
async function post(body:Row):Promise<Data>{
 const r=await fetch('/api/welmity-admin',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'outbound',...body})});
 if(r.status===401)location.replace('/admin?sessionExpired=1');
 const result=await r.json();if(!r.ok)throw Error(result.error||'Request unavailable.');return result;
}
function load(body:Row,scope:string){const key=scope+JSON.stringify(body);let p=pending.get(key);if(!p){p=post(body).finally(()=>pending.delete(key));pending.set(key,p)}return p}
function csv(raw:string){
 const rows:string[][]=[];let row:string[]=[],v='',quoted=false,closed=false;
 const s=raw.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n')+'\n';
 for(let i=0;i<s.length;i++){
  const ch=s[i];
  if(quoted){if(ch!=='"')v+=ch;else if(s[i+1]==='"'){v+='"';i++}else{quoted=false;closed=true}continue}
  if(ch===','||ch==='\n'){row.push(v.trim());closed=false;v='';if(ch==='\n'){if(row.some(Boolean))rows.push(row);row=[]}}
  else if(ch==='"'&&!v&&!closed)quoted=true;
  else if(ch==='"'||closed)throw Error('Invalid CSV quoting.');else v+=ch;
 }
 const fields=rows.shift()?.map(x=>x.toLowerCase());
 if(quoted||!fields?.includes('email')||new Set(fields).size!==fields.length||fields.some(x=>!['email','name','tag'].includes(x))||rows.some(x=>x.length!==fields.length))throw Error('Use CSV headers email,name,tag. Name and tag are optional.');
 return rows.map(x=>({email:x[fields.indexOf('email')],name:x[fields.indexOf('name')]||'',tag:x[fields.indexOf('tag')]||''}));
}
function read(file:File):Promise<FilePart>{return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve({name:file.name,mime_type:file.type,content:String(r.result).split(',')[1]});r.onerror=()=>reject(Error('Cannot open file.'));r.readAsDataURL(file)})}
export function MailControls({actor}:{actor:CommandActor}){
 const [open,set]=useState(false);
 const pages=(['email-zepto-settings','email-campaign-settings'] as const).filter(p=>permitsCommunication(actor,(p+'.view') as CommunicationAction));
 return pages.length?<details className="om-console" onToggle={e=>set(e.currentTarget.open)}><summary>Email operations · activation, budgets & emergency suspension</summary>{open&&pages.map(page=><Outbound key={page} scope={actor.id} page={page}/>)}</details>:null;
}
export default function Outbound({page,scope='',draft}:{page:Section;scope?:string;draft?:string}){
 const [outreach,restrict]=useState<string[]>();
 useEffect(()=>{if(page==='email-campaign-create'&&!draft){const handoff=takeOutreach(page,scope);if(handoff?.emails)restrict(handoff.emails)}},[page,scope,draft]);
 const [filters,filter]=useState<Row>({}),[review,reviewOp]=useState(''),[editing,setEditing]=useState('');
 const pollStart=useRef(Date.now());
 const campaign=page.startsWith('email-campaign-'),area=page.split('-')[2],settings=area==='settings',template=area==='templates',composer=['compose','create'].includes(area),editor=template||composer;
 const [data,set]=useState<Data>(),[error,err]=useState(''),[notice,say]=useState(''),[busy,wait]=useState(false),[offset,move]=useState(0),[version,reload]=useState(0);
 const [sender,choose]=useState(''),[v,write]=useState<Letter>(emptyLetter),[item,edit]=useState({id:'',revision:0}),[due,time]=useState(''),[count,tally]=useState<number>(),[detail,show]=useState<Row>(),[list,select]=useState('');
 const lock=useRef(false),dirty=useRef(false),newKey=useRef(''),initialized=useRef('');
 const storage=`welmity:outbound:${scope}:${campaign?'campaign':'zepto'}`;
 useEffect(()=>{
  let live=true;wait(true);err('');
  let selected=sender;try{if(!selected&&!settings&&scope)selected=sessionStorage.getItem(storage)||''}catch{}
  load({page,op:'load',sender:selected,offset,filters},scope).then(d=>{if(live){set(d);if(d.sender&&!settings&&scope)try{sessionStorage.setItem(storage,d.sender)}catch{}}}).catch(e=>{if(live){err(e.message);set(undefined);try{sessionStorage.removeItem(storage)}catch{}}}).finally(()=>{if(live)wait(false)});
  return()=>{live=false};
 },[page,offset,sender,version,scope,storage,settings,filters]);
 // Refresh snapshots only; never dispatch from the browser or replace unsaved edits.
 useEffect(()=>{
  if(!campaign||busy||!data||!['all','analytics','outbox'].includes(area)||
   !(data.items?.some(x=>x.state==='queued'||x.handed&&Date.now()-Date.parse(x.handed)<86400000&&Date.now()-pollStart.current<1800000)||detail?.queueState==='queued'))return;
  let live=true,running=false;
  async function poll(snapshot:Data){
   if(document.hidden||running||lock.current)return;
   running=true;
   try{
     const fresh=await load({page,op:'load',sender:snapshot.sender,offset,filters},scope);
    if(!live||lock.current||fresh.actor!==snapshot.actor||fresh.sender!==snapshot.sender)return;
    const current=detail&&await post({page,op:detail.op,sender:fresh.sender,actor:fresh.actor,id:detail.x.id,offset:detail.start}).catch(()=>null);
    if(!live||lock.current)return;
    if(current&&detail)show({...current,x:detail.x,op:detail.op,start:detail.start});
    if(current===null)show(undefined);
    set(fresh);err(current===null?'History unavailable. Reopen history to refresh it.':'');
   }catch{if(live)err('Status refresh failed. Showing the last snapshot; refresh to verify before taking action.')}
   finally{running=false}
  }
  const snapshot=data;
  const update=()=>void poll(snapshot);
  const timer=window.setInterval(update,20000);
  document.addEventListener('visibilitychange',update);
  return()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',update)};
 },[campaign,busy,data,area,detail,page,offset,scope,sender,version,filters]);
 const box=data?.boxes.find(x=>x.id===data?.sender);
 useEffect(()=>{if(box&&editor&&initialized.current!==box.id){initialized.current=box.id;restore()}},[box?.id,editor]);
 const preview=useMemo(()=>editor&&box?renderLetter(v,campaign?senderName(v,box.address,data?.name):data?.name,box.address,campaign?{email:'recipient@example.com',name:'Prudhvi'}:undefined,campaign?'#preview':undefined).html:'',[editor,box,v,data,campaign]);
 const opened=useRef('');
 useEffect(()=>{if(draft&&data&&box&&!busy&&opened.current!==draft){opened.current=draft;void act('open',{id:draft},false,r=>restore(r.value,draft,r.revision))}},[draft,data,box,busy]);
 const can=(op:string)=>data?.actions.includes(op);
 const change=(value:Partial<Letter>)=>{dirty.current=true;write(old=>({...old,...value}));if('list' in value||'segment' in value)tally(undefined)};
 function restore(value?:Letter,id='',revision=0){dirty.current=false;newKey.current='';write(value||{...emptyLetter,designation:data?.designation||''});edit({id,revision});time(value?.when||'');tally(undefined)}
 const discard=()=>!dirty.current||confirm('Discard unsaved changes?');
 useEffect(()=>{function warn(e:BeforeUnloadEvent){if(dirty.current){e.preventDefault();e.returnValue=''}}window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[]); useEffect(()=>{function guard(e:Event){if(dirty.current&&!discard())e.preventDefault()}window.addEventListener('mail-leave',guard);return()=>window.removeEventListener('mail-leave',guard)},[]);
 async function add(files:Promise<File[]>){wait(true);try{const next=await files;if(next.length+v.files.length>10||next.reduce((n,x)=>n+x.size,0)+v.files.reduce((n,x)=>n+Math.floor(x.content.length*.75)-Number(x.content.endsWith('='))-Number(x.content.endsWith('==')),0)>2097152)throw Error('Up to 10 attachments and 2 MiB combined.');change({files:[...v.files,...await Promise.all(next.map(read))]})}catch(e){err((e as Error).message)}finally{wait(false)}}
 async function act(op:string,params:Row={},refresh=true,after?:(d:Data)=>void){
  if(busy||lock.current||!data)return;lock.current=true;wait(true);err('');say('');
  try{const res=await post({page,op,sender:data.sender,actor:data.actor,...params,...(outreach&&['count','send','schedule'].includes(op)?{outreach}:{})});say(res.notice||'');after?.(res);if(refresh){show(undefined);reload(n=>n+1)}}catch(e){err(e instanceof Error?e.message:'Request unavailable.')}finally{lock.current=false;wait(false)}
 }
 function submit(op:string,confirmed=false){
  if(outreach&&op==='save'){err('The outreach selection is temporary. Submit after review or return to Outreach to reselect.');return}
  if(campaign&&op!=='save'&&!confirmed){reviewOp(op);return}
  if(!campaign&&op!=='save'&&!confirm(`${op==='send'?'Submit now':'Schedule'} from ${box?.address}? I confirm this is a permitted transactional notification, not a promotion.`))return;
  newKey.current||=crypto.randomUUID();
  void act(op,{id:item.id||newKey.current,revision:item.revision,value:{...v,when:due},due:due?new Date(due+':00+05:30').toISOString():'',count,confirm:true,transactional:!campaign},true,res=>{
   if(op==='save'){edit({id:item.id||newKey.current,revision:res.revision});dirty.current=false}else restore();
  });
 }
 const refresh=()=>{show(undefined);reload(n=>n+1)};
 const writable=item.id?can('edit'):can(template?'create':'compose');
 const attach=composer&&!campaign&&can('attach');
 const unsupported=(campaign||!!data?.health.configured)&&((v.files.length&&!data?.binary)||(!v.plain&&/<img /i.test(v.html)&&!data?.inline));
 const available=!!(data?.health.active&&box?.verified&&(!campaign||count)&&!unsupported);
 const selector=(kind:string,value:string,fn:(x:string)=>void)=><select aria-label={kind} value={value} onChange={e=>fn(e.target.value)}><option value="">{kind==='list'?'Choose audience':'All eligible contacts'}</option>{data?.options?.filter(x=>x.kind===kind).map(x=><option key={x.id} value={x.id}>{x.title} {x.tag&&`· ${x.tag}`}</option>)}</select>;
 const details=async(x:Row,op:string,start=0)=>{
  if(campaign&&data&&detail&&x.handed&&x.state==='finished'&&start===detail.start){
   if(busy||lock.current)return;
   lock.current=true;wait(true);err('');say('');
   const request={page,sender:data.sender,actor:data.actor,id:x.id};
   try{
    const sync=await post({...request,op:'sync'});
    const [fresh,current]=await Promise.all([post({page,sender:data.sender,op:'load',filters,offset}),post({...request,op,offset:start})]);
    if(fresh.actor!==data.actor||fresh.sender!==data.sender)throw Error('Reopen after changing identity.');
    set(fresh);say(sync.notice);show({...current,x:fresh.items?.find(i=>i.id===x.id)||x,op,start});
   }catch(e){err(e instanceof Error?e.message:'Refresh unavailable.')}finally{lock.current=false;wait(false)}
   return;
  }
  await act(op,{id:x.id,offset:start},false,r=>show({...r,x,op,start}));
 };
 const desk=data&&{data,act,filters,filter:(f:Row)=>{filter(f);move(0)},busy,error,notice};
 if(editing&&area==='all')return <><button onClick={()=>{if(window.dispatchEvent(new Event('mail-leave',{cancelable:true})))(setEditing(''),reload(n=>n+1))}}>← All Campaigns</button><Outbound page="email-campaign-create" scope={scope} draft={editing}/></>;
 return <section className={campaign?'om cd':'om'} aria-busy={busy}>
 <header><div><small>WELMITY / EMAIL</small><h1>{sections[page][0]}</h1></div></header>
 {busy&&<div role="status" className="om-progress">Working…</div>}{error&&<p role="alert" className="wa-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {data&&<fieldset disabled={busy}><div className="om-row"><strong>{data.health.active?'Active':!data.enabled?'Disabled':data.suspended?'Suspended':'Not ready'}</strong>
 {!settings&&<select aria-label="Authorized sender" value={data.sender||''} onChange={e=>{if(!discard())return;restore();move(0);filter({});show(undefined);select('');choose(e.target.value);set(undefined);say('')}}>{data.boxes.map(x=><option key={x.id} value={x.id}>{x.address}{campaign?'':x.verified?' · Verified':' · Draft only'}</option>)}</select>}
 <span>{campaign?'Zoho Campaigns India · consented marketing only':'Transactional only · no promotions'}</span></div>
 {campaign&&box&&!settings&&<details><summary>Sender details · {box.address}</summary><p>{box.verified?'Assigned · Campaigns list access confirmed':'Draft only'} · Sender approval and domain verification are managed by Zoho, not independently verified here.</p></details>}
 {settings?<article><h2>Provider readiness</h2>
 <p>{data.health.configured?'Server configuration present':'Server configuration required.'} · {data.health.verified?(campaign?'Mailing list access confirmed':'Domain verified'):'No current verification'} · {data.health.worker?'Worker reporting':'Worker not ready'} · {data.health.release?'Release enabled':'Release locked'}</p>
 {campaign&&data.campaign&&<section aria-label="Zoho Campaigns connection">
  <h3>Zoho Campaigns India · {data.campaign.oauth?(data.campaign.info?'Connected':'Authorization stored · live status unconfirmed'):data.campaign.linked?'Reconnect required':'Not connected'}</h3>
  <p>Contact topic sync requires ZohoCampaigns.contact.UPDATE. For older grants, reconnect Campaigns, select the topic again, verify and re-enable sending.</p>
  {data.campaign.linked&&<p>Authorized {stamp(data.campaign.linked)}. Confirm the organization and verified senders in Zoho Campaigns.</p>}
  {data.campaign.owner&&data.campaign.production&&<>
   <p>Use the intended Zoho organization. Connecting does not change Mail accounts or enable sending.</p>
   <div className="om-row">
    <button disabled={!data.campaign.clientReady} onClick={()=>{
     if(data.campaign.linked&&!confirm('Replace Campaigns access? A successful reconnect clears the topic and disables sending.'))return;
     void act('connect',{revision:data.revision,confirm:true},false,res=>{
      const url=new URL(res.authorization);
      if(url.origin!=='https://accounts.zoho.in'||url.pathname!=='/oauth/v2/auth')throw Error('Invalid authorization URL.');
      location.assign(url.href);
     });
    }}>{data.campaign.linked?'Reconnect':'Connect Zoho Campaigns'}</button>
    {data.campaign.linked&&<button onClick={()=>{if(confirm('Remove the stored Campaigns grant from WELMITY and suspend sending? This does not revoke access at Zoho or recall submissions.'))void act('disconnect',{revision:data.revision,confirm:true})}}>Disconnect</button>}
   </div>
   {data.campaign.oauth&&(!data.campaign.info?<p role="alert">Could not check topics. Refresh or reconnect before verifying access.</p>:
    data.campaign.info.required?<form key={'topic'+data.revision} onSubmit={e=>{
     e.preventDefault();const topic=new FormData(e.currentTarget).get('topic');
     if(confirm('Save this topic for all campaigns and suspend sending until verified?'))void act('topic',{topic,revision:data.revision,confirm:true});
    }}><label>Campaign topic <select name="topic" required defaultValue={data.campaign.topic}>
     <option value="">Choose a topic</option>{data.campaign.info.topics.map((t:Row)=><option key={t.id} value={t.id}>{t.name}</option>)}
    </select></label><button disabled={!data.campaign.info.topics.length}>Save topic</button></form>:
    <p>Contact topics are not enabled in Zoho. {data.campaign.topic&&<button onClick={()=>void act('topic',{topic:'',revision:data.revision,confirm:true})}>Clear topic and suspend</button>}</p>)}
  </>}
  <p>Reservation: {data.unit?`${data.unit} paise per recipient`:'not configured'}. Scheduled jobs stay in WELMITY until due; cancellation cannot recall a provider submission.</p>
 </section>}
 <p>Last verification {stamp(data.checked)} · Queue heartbeat {stamp(data.heartbeat)} · Rejected / uncertain in 24h: {data.failures}</p>
 {data.zepto&&<section aria-label="ZeptoMail configuration">
 <h3>Server configuration · {data.zepto.production?'Production':'Production not confirmed'}</h3>
 <p>Send key: {data.zepto.key?'present':'missing or invalid'} · Default sender: {data.zepto.sender?'configured':'incomplete'} · {data.zepto.region||'No approved region'} · {data.zepto.endpoint||'Check API URL'}</p>
 <p>Agent key: {data.zepto.agent?'present':'missing'} · Optional API verification: domain key {data.zepto.domainKey?'present':'missing or invalid'}, OAuth renewal {data.zepto.oauth?'configured':'not configured'}</p>
 <p><strong>Delivery tracking: {data.zepto.webhook?'signing configured, subscription unconfirmed':'unavailable'}</strong> · Optional webhook: /api/zeptomail-events. Sending does not require tracking. Submitted means the provider accepted the request, not that the email was delivered.</p>
 <p>Your assigned senders: {data.boxes.length} · On a verified domain: {data.boxes.filter(x=>x.verified).length}</p>
 <p>Reservation per recipient: {data.zepto.cost?`${data.zepto.cost} paise`:'not set'} · Activation: {data.enabled?'on':'off'} · Emergency suspension: {data.suspended?'on':'off'}</p>
 <h3>Provider checks</h3>
 <p>welmity.com · {data.health.verificationSource==='owner'?'Owner-confirmed for WELMITY_Administrator (not checked by API)':data.health.verificationSource==='api'?'API-confirmed domain (one-hour cache)':data.zepto.manual?'Owner confirmation no longer matches configuration':'No current confirmation'}.</p>
 {can('verify')&&data.zepto.owner&&data.zepto.production&&<div className="om-row">
 <button disabled={!data.zepto.canConfirm||(data.enabled&&!data.suspended)} onClick={()=>{if(confirm('I confirmed in Zoho CPaaS that welmity.com is verified and associated with WELMITY_Administrator and that the configured sending key belongs to this Agent. Record my confirmation instead of OAuth verification? Sending will remain suspended.'))void act('verify',{method:'owner',domain:'welmity.com',agent:'WELMITY_Administrator',revision:data.revision,confirm:true})}}>Confirm as Owner</button>
 {data.zepto.manual&&<button onClick={()=>{if(confirm('Revoke Owner confirmation and suspend sending?'))void act('verify',{method:'revoke',revision:data.revision,confirm:true})}}>Revoke confirmation</button>}
 </div>}
 </section>}
 <p>Reserved today: {data.usage.today} · Month: {data.usage.total} recipient units / ₹{(Number(data.usage.spent)/100).toFixed(2)} · UTC · Not a provider balance</p>
 <form key={data.revision} onSubmit={e=>{e.preventDefault();const fields=Object.fromEntries(Array.from(new FormData(e.currentTarget),([k,x])=>[k,Number(x)]));if(confirm('Apply these channel-wide limits?'))void act('limits',{...fields,revision:data.revision,confirm:true})}}>
 <div className="om-grid">{[['daily','Recipients / day'],['batch','Jobs / tick (1–10)'],['credits','Recipient units / month'],['budget','Monthly ceiling (paise)']].map(([key,title])=><label key={key}>{title}<input disabled={!can('limits')||!data.admin} required type="number" name={key} min={key==='batch'?1:0} defaultValue={data[key]}/></label>)}</div>
 {can('limits')&&data.admin&&<button>Save limits</button>}</form>
 <div className="om-row">{can('verify')&&data.admin&&<button disabled={campaign?!data.health.configured||!data.campaign?.production:!data.zepto?.production||!data.zepto?.canVerify} onClick={()=>{if(!data.zepto?.manual||confirm('Replace Owner confirmation with API verification? A failed check suspends sending.'))void act('verify',{...(campaign?{method:'campaign'}:{}),revision:data.revision,confirm:true})}}>{campaign?'Verify Campaigns access':'Verify via OAuth'}</button>}
 {can('activate')&&data.admin&&[true,false].map(enabled=><button key={String(enabled)} disabled={enabled?!data.health.ready||data.health.active:!data.enabled} onClick={()=>{if(confirm(enabled?'Enable sending, including pending jobs?':'Disable this channel?'))void act('activate',{revision:data.revision,enabled,confirm:true})}}>{enabled?'Activate / resume':'Disable'}</button>)}
 {can('suspend')&&<button className="om-stop" onClick={()=>act('suspend',{confirm:true})}>Emergency suspend</button>}</div><p>In-flight messages cannot be recalled. Configuration requires recent administrator sign-in.</p></article>:!box?<article>Ask an administrator to assign a sender in Employee Access.</article>:<>
 {data.stats&&<article><h2>Recorded outcomes</h2><div className="om-row">{[...data.stats,...data.events||[]].map(x=><strong key={x.state||x.kind}>{outcomeLabel(x.state||x.kind)} · {x.n}</strong>)}</div>{!data.stats.length&&<p>No delivery records for this sender.</p>}{campaign&&<p>Open Analytics → deliveries for Zoho report totals. Submission is not proof of individual delivery.</p>}</article>}
 {editor&&<SplitComposer html={preview}><div className="om-row"><h2>{item.id?'Saved':'New'} {template?'template':'draft'}</h2><button onClick={()=>{if(discard())restore()}}>New</button></div>
 <fieldset disabled={!writable}>
 {!!data.templates?.length&&<select aria-label="Use template" value="" onChange={e=>{if(e.target.value)void act('open',{id:e.target.value},false,r=>{const {html,subject,purpose,designation,branded,plain}=r.value;change({html,subject,purpose,designation,branded,plain})})}}><option value="">Apply template…</option>{data.templates.map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select>}
 {!campaign&&<><select aria-label="Transactional purpose" value={v.purpose} onChange={e=>change({purpose:e.target.value})}><option value="">Select purpose</option>{purposes.map(x=><option key={x}>{x}</option>)}</select>{!template&&(['to','cc','bcc'] as const).map(k=><Chips key={k} label={k.toUpperCase()} value={v[k]} change={x=>change({[k]:x})}/>)}</>}
 {campaign&&composer&&<><div className="om-grid"><label>Campaign name<input maxLength={120} value={v.campaignName||''} placeholder="Defaults to subject" onChange={e=>change({campaignName:e.target.value})}/></label><label>Sender display name<input maxLength={80} placeholder={senderName({},box.address,data.name)} value={v.fromName||''} onChange={e=>change({fromName:e.target.value})}/></label><label>Audience{selector('list',v.list,list=>change({list}))}</label><label>Segment{selector('segment',v.segment,segment=>change({segment}))}</label></div><p className="cd-note">{count==null?'Preview eligible recipients before submission.':`${count} eligible before final Zoho topic and suppression checks.`}</p></>}
 <label>Subject<input maxLength={200} value={v.subject} onChange={e=>change({subject:e.target.value})}/></label>
 <div className="om-row"><button aria-pressed={v.branded} onClick={()=>change({branded:true})}>Branded Email</button><button aria-pressed={!v.branded} onClick={()=>change({branded:false})}>Plain Email</button></div>
 {v.branded&&<label>{campaign?senderName(v,box.address,data.name):data.name} · Designation<input placeholder="Team Member" maxLength={100} value={v.designation} onChange={e=>change({designation:e.target.value})}/></label>}
 {campaign&&<><div className="om-row"><button onClick={()=>change({html:(v.plain?'Dear {{name}},\n\n':'<p>Dear {{name}},</p>')+v.html})}>Add greeting</button><button onClick={()=>change({html:v.html+' {{email}}'})}>Append email</button></div><p>Use {'{{name}}'} for first name (fallback: Customer). Preview uses sample data. Personalization syncs saved names to Zoho. Branded messages include a signature automatically.</p></>}
 <Editor content={v.html} plain={!!v.plain} change={(html,plain)=>change({html,plain})} disabled={!writable||busy} limit={attach?250000:0} signature={campaign&&v.branded?'':data.signature||`${data.name}\n${v.designation||'Team Member'}\n${box.address}`} warn={err}/>
 {attach&&<><label>Binary attachments · PDF, JPEG, PNG · 10 files / 2 MiB total<input type="file" accept=".pdf,.png,.jpg,.jpeg" multiple onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';void add(Promise.resolve(files))}}/></label>
 {data.drive&&<><p>Drive selection attaches a private copy to this draft, not a public link.</p><ZohoDrivePicker disabled={busy} selected={[]} onChange={rows=>void add(Promise.all(rows.map(driveCopy)))}/></>}</>}
 {campaign&&composer&&<><button onClick={()=>{const url=prompt('Existing HTTPS document URL on www.welmity.com. Only use materials approved for marketing.');if(!url)return;if(!hostedDocument(url)||(v.links?.length||0)>=10)return err('Use up to ten WELMITY PDF, PNG or JPEG links. No private Drive links.');change({links:[...new Set([...(v.links||[]),url])]})}}>Add hosted document link</button>
 {v.links?.map(url=><button key={url} onClick={()=>change({links:v.links?.filter(x=>x!==url)})}>Hosted link · {url} ×</button>)}<p>Hosted links are not attachments.</p></>}
 {unsupported&&<p role="alert">The configured provider cannot deliver these files or inline images. Remove them or use an approved hosted link.</p>}
 </fieldset>
 {v.files.map((f,i)=><Attachment key={f.name+i+item.id+f.content.slice(-32)} name={f.name} file={async()=>new Blob([Uint8Array.from(atob(f.content),c=>c.charCodeAt(0))],{type:f.mime_type})} warn={err} remove={writable?()=>change({files:v.files.filter((_,n)=>n!==i)}):undefined}/>)}
 <div className="om-row">{writable&&<button onClick={()=>submit('save')}>Save {template?'template':'draft'}</button>} {composer&&writable&&<button onClick={()=>{if(!confirm('Discard this composition and its saved draft?'))return;if(!item.id)restore();else void act('discard',{...item,confirm:true},true,()=>restore())}}>Discard</button>}
 {outreach&&<details open><summary>Hospital Outreach · {outreach.length} candidate addresses · this visit only</summary><p>Only selected addresses already eligible in your chosen audience will be included. No contacts or consent added. Draft saving is unavailable for this selection.</p>{outreach.join(', ')}</details>}
 {campaign&&composer&&<button disabled={!v.list} onClick={()=>act('count',{list:v.list,segment:v.segment},false,r=>tally(r.count))}>Preview count {count!==undefined&&`· ${count}`}</button>}
 {can('send')&&<button className="om-primary" disabled={!available} onClick={()=>submit('send')}>Send now</button>}
 {can('schedule')&&<><label>Schedule · IST (UTC+05:30)<input type="datetime-local" value={due} onChange={e=>{dirty.current=true;time(e.target.value)}}/></label><button disabled={!available||!due} onClick={()=>submit('schedule')}>Schedule</button></>}</div>
 <p>No patient records, identity documents or clinical details. Save before navigating away.</p></SplitComposer>}
 {review&&<Dialog title="Review campaign" close={()=>reviewOp('')}><h3>{v.campaignName||v.subject}</h3><p>Subject: {v.subject}</p><p>{senderName(v,box.address,data.name)} · {box.address}</p><p>{data.options?.find(x=>x.id===v.list)?.title} · {count} eligible · {review==='send'?'Send now':due+' IST'}</p><p>Check the preview and explicit consent. Submission cannot be recalled. Provider restrictions and budget limits still apply.</p><button className="om-primary" disabled={!available||busy} onClick={()=>{reviewOp('');submit(review,true)}}>Confirm {review}</button></Dialog>}
 {area==='audience'&&<article><h2>Audience lists & reusable segments</h2>
 <div className="om-row">{selector('list',list,select)}{['lists','segments'].map(op=>can(op)&&<button key={op} onClick={()=>{const title=prompt('Name');if(!title)return;const tag=op==='segments'?prompt('Exact contact tag to match across lists'):'';if(tag!==null)void act(op,{title,tag})}}>New {op==='lists'?'list':'segment'}</button>)}</div>
 <p>{data.options?.filter(x=>x.kind==='segment').map(x=>`${x.title} · ${x.tag}`).join(' / ')}</p>
 {can('import')&&<label>CSV Import · email,name,tag · up to 500 rows per import · new records start without consent<input type="file" accept=".csv" disabled={!list} onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{if(f.size>200000)throw Error('CSV exceeds 200 KB.');const contacts=csv(await f.text());if(confirm(`Import ${contacts.length} rows into the selected list?`))void act('import',{id:list,contacts})}catch(e){err(e instanceof Error?e.message:'Invalid CSV.')}}}/></label>}
 </article>}
 {campaign&&data.contacts&&desk&&<Contacts {...desk} suppression={area==='suppression'} list={list}/>}
 {campaign&&!editor&&data.items&&desk&&<CampaignTable {...desk} analytics={area==='analytics'} detail={detail} details={details} close={()=>show(undefined)} edit={x=>setEditing(x.id)} timing={x=>queueTiming(x,data)}/>}
 {(!campaign||editor)&&data.items&&<article><h2>{template?'Saved templates':composer?'Saved drafts':'Submission records'}</h2>
 {!data.items.length&&<p>No records for this sender.</p>}
 {campaign&&data.items.some(x=>x.state==='queued')&&<p>Worker heartbeat: {stamp(data.heartbeat)} · Checks every five minutes. Status refreshes automatically.</p>}
 {data.items.slice(0,50).map(x=><div className="om-record" key={x.id}><div><b>{x.title}</b><p>{outcomeLabel(x.state==='blocked'?'blocked':x.provider_status?.state||x.outcome||x.state)} · {stamp(x.status_time||x.updated)} {x.due&&` / ${campaign?'Scheduled':'Due'} ${stamp(x.due)} · ${x.total} jobs`}</p>{x.provider_status?.note&&<small>{providerNote(x.provider_status.note)}</small>}
 {campaign&&x.next_due&&<p>{queueTiming(x,data)}</p>}</div><div className="om-row">
 {editor&&<button onClick={()=>{if(discard())void act('open',{id:x.id},false,d=>restore(d.value,x.id,d.revision))}}>Open</button>}
 {['history','deliveries'].map(op=>can(op)&&<button key={op} onClick={()=>details(x,op)}>{op}</button>)}
 {['duplicate','delete',...(x.state==='queued'?['pause']:[]),...(['paused','blocked'].includes(x.state)?['resume']:[]),...(['queued','paused','blocked'].includes(x.state)?['cancel']:[]),...(x.retryable?['retry']:[])].map(op=>can(op)&&<button key={op} onClick={()=>{if(confirm(`${op} “${x.title}”?`))void act(op,{id:x.id,revision:x.revision,confirm:true},true,()=>{if(op==='delete'&&item.id===x.id)restore()})}}>{op}</button>)}
 </div></div>)}</article>}
 {(offset>0||(data.items?.length||data.contacts?.length||0)>50)&&<div className="om-row"><button disabled={!offset} onClick={()=>move(offset-50)}>Previous</button><button disabled={(data.items?.length||data.contacts?.length||0)<=50} onClick={()=>move(offset+50)}>Next</button></div>}
 {!campaign&&detail&&<article><h2>{detail.x.title} · delivery history</h2><p>Submitted means provider acceptance only. Delivery requires provider confirmation. Reconcile uncertain outcomes before any further sends.</p>
 {detail.providerStatus&&<p>Zoho: {outcomeLabel(detail.queueState==='blocked'?'blocked':detail.providerStatus.detail.state)} · {stamp(detail.providerStatus.stamp)} {providerNote(detail.providerStatus.detail.note)}</p>}
 {detail.jobs.slice(0,50).map((x:Row,i:number)=><div className="om-record" key={i}><b>{detail.queueState==='blocked'&&x.state==='waiting'?(x.attempts?'Blocked':'Blocked · not submitted'):outcomeLabel(['waiting','unknown'].includes(x.state)&&['draft','pending_approval','approved'].includes(detail.providerStatus?.detail.state)?detail.providerStatus.detail.state:x.state)} · attempts {x.attempts}</b><span>{x.reference} {x.note} · {stamp(x.updated)}</span></div>)}
 {detail.start>0&&<button onClick={()=>details(detail.x,detail.op,detail.start-50)}>Previous</button>}{detail.jobs.length>50&&<button onClick={()=>details(detail.x,detail.op,detail.start+50)}>Next</button>}
 <h3>Recent audit events</h3>{detail.history.map((x:Row,i:number)=><p key={i}>{stamp(x.stamp)} · {outcomeLabel(x.status?.state||x.kind)} {x.status?.note}</p>)}</article>}
 </>}</fieldset>}</section>;
}

'use client';
import {useEffect,useState} from 'react';
import {mailPost} from './zoho-connection-panel';
import {clearMailSession} from './zoho-mail-cache';
import type {CommandActor} from './command-navigation';
import {permitsCommunication} from '../../lib/admin/communication-access';

function useDesk<T,>(op:string){
 const [data,set]=useState<T|null>(null),[error,warn]=useState(''),[version,refresh]=useState(0);
 useEffect(()=>{let current=true;warn('');set(null);mailPost({action:'email-desk',op}).then(v=>{if(current)set(v)}).catch(e=>{if(current)warn(e.message)});return()=>{current=false}},[op,version]);
 return {data,warn,pending:error?<p role="alert">{error} <button onClick={()=>refresh(n=>n+1)}>Retry</button></p>:!data?<p role="status">Loading…</p>:null};
}
export function MailboxPicker(){
 const {data,warn,pending}=useDesk<{items:{id:string;name:string}[];selected:string;version:string}>('choices');
 const [busy,lock]=useState(false);
 if(!data)return pending;
 if(!data.items.length)return null;
 return <div className="wem wem-toolbar">{pending}<label>Business mailbox<select disabled={busy} value={data.selected??''} onChange={async e=>{
  const mailbox=e.target.value;if(!confirm('Switch mailbox and discard unsaved edits?'))return;lock(true);
  try{await mailPost({action:'email-desk',op:'choose',mailbox,version:data.version,confirm:true});clearMailSession();window.location.reload()}catch(e){warn((e as Error).message);lock(false)}
 }}><option disabled value="">Choose mailbox</option>{data.items.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label></div>;
}
export function MailSettings({owner}:{owner:boolean}){
 const {data,pending,warn}=useDesk<Record<string,boolean>>('settings');
 const [note,set]=useState('');
 return <section className="wc-home wem"><h1>Email settings</h1>{pending}<article className="wk-panel"><h2>Workspace capabilities</h2><p>Server switches. Each account also needs valid provider access.</p><dl className="wem-settings">{Object.entries(data??{}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v?'Enabled':'Disabled'}</dd></div>)}</dl><p>Drafts expire after 30 days and templates after 365 days. Archived and trashed records expire within seven days. Zoho manages live message retention.</p>
 {owner&&<button className="wa-secondary" onClick={async()=>{if(!confirm('Permanently purge expired WELMITY records?'))return;try{await mailPost({action:'email-purge'});set('Expired records purged.')}catch(e){warn((e as Error).message)}}}>Purge expired records</button>}<p role="status">{note}</p></article></section>;
}
const date=(v:string)=>new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
export function MailHistory({scheduled=false}:{scheduled?:boolean}){
 const {data,pending}=useDesk<{rows:{action:string;created_at:string;scheduled:string|null}[]}>(scheduled?'schedule':'history');
 return <article className="wk-panel wem"><h2>{scheduled?'Scheduled submissions':'Delivery history'}</h2><p>Your last 30 days · IST. Acceptance is not a delivery receipt. Manage pending schedules in Zoho.</p>{pending}
 {data&&!data.rows.length&&<p>No submissions.</p>}{!!data?.rows.length&&<div className="wa-table-scroll"><table><thead><tr><th>Submitted</th><th>Result</th><th>Scheduled for</th></tr></thead><tbody>{data.rows.map((x,i)=><tr key={i}><td>{date(x.created_at)}</td><td>{x.action.replace(/^zoho_(send_)?/,'').replaceAll('_',' ')}</td><td>{x.scheduled?date(x.scheduled):'—'}</td></tr>)}</tbody></table></div>}</article>;
}
type Row={id:string;subject:string;from:string;archived:boolean};
export function MailFolders({mode,staff}:{mode:'archive'|'starred'|'trash';staff?:CommandActor}){
 const [boxes,set]=useState<{id:string;address:string}[]>([]),[mailbox,pick]=useState(''),[folder,choose]=useState<'inbox'|'sent'>(staff&&!permitsCommunication(staff,'email-inbox.view')?'sent':'inbox');
 const [rows,list]=useState<Row[]>([]),[error,warn]=useState(''),[busy,lock]=useState(true),[start,page]=useState(1),[more,next]=useState(false),[body,show]=useState(''),[reload,refresh]=useState(0);
 const op=mode==='trash'?'trashList':mode==='archive'?'archiveList':'starred';
 const canManage=!staff||permitsCommunication(staff,`email-${folder}.manage`)&&(mode==='starred'||permitsCommunication(staff,mode==='archive'?'email-archive.restore':'email-trash.restore'));
 useEffect(()=>{let current=true;lock(true);warn('');list([]);show('');next(false);
  async function load(){
   const v=await mailPost({action:'zoho-read-status',folder});if(!current)return;
   const choices=v.mailboxes.filter((x:{address:string})=>!staff||x.address!=='admin@varadanexus.com');set(choices);
   if(!v.enabled||!choices.length)throw Error('No eligible live folder for this mailbox.');
   const id=mailbox||choices[0].id;
   const result=await mailPost({action:'mail-operation',op,mailbox:id,folder,start});if(current){list(result.rows);next(result.more)}
  }
  void load().catch(e=>{if(current)warn(e.message)}).finally(()=>{if(current)lock(false)});return()=>{current=false};
 },[op,folder,mailbox,start,reload,staff]);
 async function act(message:string,action:string){lock(true);warn('');show('');try{
  const v=await mailPost({action:'mail-operation',op:action,message,mailbox:mailbox||boxes[0]?.id,folder});
  if(typeof v.body==='string')show(v.body||'Empty message');else{clearMailSession();refresh(n=>n+1)}
 }catch(e){warn((e as Error).message)}finally{lock(false)}}
 return <article className="wk-panel"><h2>{mode==='archive'?'Archived messages':mode==='starred'?'Important messages':'Zoho Trash'}</h2>
 <fieldset className="wem-actions" disabled={busy}><select aria-label="Mailbox" value={mailbox||boxes[0]?.id||''} onChange={e=>{pick(e.target.value);page(1)}}>{boxes.map(x=><option key={x.id} value={x.id}>{x.address}</option>)}</select>
 <label>{mode==='trash'?'Restore to':'Folder'} <select value={folder} onChange={e=>{choose(e.target.value==='sent'?'sent':'inbox');page(1)}}>{(['inbox','sent'] as const).map(f=>(!staff||permitsCommunication(staff,`email-${f}.view`))&&<option key={f} value={f}>{f}</option>)}</select></label><button onClick={()=>refresh(n=>n+1)}>Refresh</button></fieldset>
 {error&&<p role="alert">{error}</p>}{busy?<p>Loading…</p>:!error&&!rows.length&&<p>No messages.</p>}
 {body&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{body}</pre>}
 {rows.map(m=><div className="wem-toolbar" key={m.id}><button disabled={busy} onClick={()=>act(m.id,mode==='trash'?'trashBody':'body')}>{m.subject||'(No subject)'}</button><span>{m.from}</span>{canManage&&<button className="wa-secondary" disabled={busy} onClick={()=>act(m.id,mode==='trash'?'restoreTrash':mode==='starred'?'unstar':'unarchive')}>{mode==='trash'?'Restore':mode==='starred'?'Unstar':'Unarchive'}</button>}</div>)}
 <div className="wem-actions"><button disabled={busy||start===1} onClick={()=>page(start-20)}>Previous</button><button disabled={busy||!more||start>=1001} onClick={()=>page(start+20)}>Next</button></div></article>;
}
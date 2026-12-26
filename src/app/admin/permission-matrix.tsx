'use client';
import {useState,useEffect} from 'react';
import {departments} from './command-navigation';
import {resources} from './access-catalog';
import {assignable,selection,permissionName,grantDescription,dependencies} from '../../lib/admin/staff-access';
import './permissions.css';
export const changePermission=(v:string[],id:string,p:string,on:boolean)=>selection(v,[`${id}.${p}`],on);
export default function PermissionMatrix({value,onChange,disabled=false,roleId,baseline=[],assigned=0,allowed}:{value:string[];onChange:(v:string[])=>void;disabled?:boolean;roleId?:string;baseline?:string[];assigned?:number;allowed?:string[]}){
 const [q,search]=useState(''),[ws,select]=useState('Administration'),[tab,open]=useState('Page & action permissions'),[advanced,filter]=useState('');
 const [events,history]=useState<string[]>([]);useEffect(()=>{if(tab!=='History'||!roleId)return;const ac=new AbortController();history(['Loading history…']);void fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',signal:ac.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'role-history',id:roleId})}).then(async r=>{if(!r.ok)throw Error();const data=await r.json();if(!ac.signal.aborted)history(data.events.map((e:{created_at:string;added:string[]|null;removed:string[]|null})=>new Date(e.created_at).toLocaleString()+' · '+(e.added&&e.removed?'Added: '+(e.added.join(', ')||'none')+' · Removed: '+(e.removed.join(', ')||'none'):'Change recorded; historical grant details unavailable.')))}).catch(()=>{if(!ac.signal.aborted)history(['History unavailable.'])});return()=>ac.abort()},[tab,roleId]);
 const [orgReady,ready]=useState(false);useEffect(()=>{const ac=new AbortController();void fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',signal:ac.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'organization',op:'ready'})}).then(async r=>{if(r.ok){const x=await r.json();if(!ac.signal.aborted)ready(x.installed===true)}}).catch(()=>{});return()=>ac.abort()},[]);
  const selectable=(k:string)=>assignable.includes(k)&&(allowed?allowed.includes(k):true)&&(orgReady||!k.startsWith('org_'));
 const eligible=[...new Set(assignable.filter(k=>selectable(k)&&!['pages.explicit','document_ops.explicit'].includes(k)))];
 const bulk=(label:string,ids:string[])=>{
  const available=ids.filter(k=>eligible.includes(k)),count=available.filter(k=>value.includes(k)).length;
  return available.length?<label className="wa-check"><input type="checkbox" disabled={disabled} checked={count===available.length} ref={node=>{if(node)node.indeterminate=count>0&&count<available.length}} onChange={e=>onChange(selection(value,available,e.target.checked))}/>{label} · {count}/{available.length}</label>:null;
 };
 const delta=value.filter(k=>!baseline.includes(k)),removed=baseline.filter(k=>!value.includes(k));
 const groups=new Map<string,Map<string,string[]>>();
 for(const key of new Set(assignable.filter(selectable))){
  const page=key.startsWith('page:')?key.slice(5,-5):'';
  const [area,id]=page.split('/'),moduleId=key.split('.')[0];
  const dept=departments.find(d=>page?d.id===area:d.pages.includes(moduleId));
  const resource=resources.find(r=>r.keys.includes(key)&&!r.route.startsWith('/api/'))??resources.find(r=>r.keys.includes(key));
  const nav=page&&id?resources.find(r=>r.workspace===dept?.title&&r.route.split('?page=')[1]?.split('&')[0]===id):undefined;
  const workspace=dept?.title??(page?'Personal account & security':key==='pages.explicit'?'Administration':moduleId==='document_ops'?'Document Management':resource?.workspace==='Existing role grants'?'Administration':resource?.workspace??'Administration');
  const label=page?(nav?.label??permissionName(key).slice(5)):key==='pages.explicit'?'Page restrictions':moduleId==='document_ops'?'Document operations':resource&&resource.route.startsWith('/admin/workspaces/')?resource.label:permissionName(key).split(' · ')[0];
  if(![workspace,label,permissionName(key),grantDescription(key)].join(' ').toLowerCase().includes(q.trim().toLowerCase()))continue;
  const pages=groups.get(workspace)??new Map<string,string[]>();pages.set(label,[...(pages.get(label)??[]),key]);groups.set(workspace,pages);
 }
 const spaces=[...groups.keys()],active=groups.has(ws)?ws:spaces[0],pages=groups.get(active);
 const inventory=tab==='Advanced';
 return <section className="wp-matrix">
  <div className="wp-heading"><div><h3>Access configuration</h3><p>{assigned} employees · {delta.length} additions · {removed.length} removals</p></div><span className="wp-count" role="status">{value.length} selected</span></div>
  <nav aria-label="Role configuration" className="iam-tabs">{['General','Page & action permissions','Record scopes','Field restrictions','Delegation','Effective access','Change review','History','Advanced'].map(t=><button type="button" key={t} aria-pressed={t===tab} onClick={()=>open(t)}>{t}</button>)}</nav>
  {tab==='General'&&<p>Set the role name above. Use page and action permissions to define access, then review changes before saving. Approval is separate from assignment.</p>}
  {tab==='Record scopes'&&<ScopeControls value={value} onChange={onChange} disabled={disabled} selectable={selectable}/>}
  {tab==='Field restrictions'&&<p>Staff mobile and session indicators are Owner-only. Linked synthetic enquiries require enquiry read access. No generic medical, financial, document or contact unmask grant exists.</p>}
  {tab==='Effective access'&&<><p>Role preview only. Account status, page restrictions, exceptions and resource assignments still apply.</p>{value.length?value.map(k=>{const missing=dependencies(k).filter(d=>!value.includes(d));return <p key={k}>{permissionName(k)} · {!selectable(k)?'Protected or unavailable':missing.length?'Missing '+missing.map(permissionName).join(', '):'Role prerequisites met'}</p>}):'No role grants.'}</>}
  {tab==='Page & action permissions'&&<>
   <div className="wp-tools"><input type="search" placeholder="Search modules, pages and actions" aria-label="Search permissions" value={q} onChange={e=>search(e.target.value)}/><button type="button" className="wa-secondary" onClick={()=>open('Change review')}>Review changes</button></div>
   <div className="wp-bulk">{bulk('All eligible permissions',eligible)}<button type="button" className="wa-secondary" disabled={disabled} onClick={()=>onChange(selection(value,eligible,false))}>Clear eligible selection</button></div>
   <p>Bulk changes preserve restriction switches. Prerequisites are included automatically. Removing a prerequisite removes dependent actions.</p>
   <div className="iam-split"><nav aria-label="Workspaces">{spaces.map(w=><button key={w} type="button" aria-pressed={w===active} onClick={()=>select(w)}>{w}</button>)}</nav>
    <section key={active}>{pages?<><div className="wp-heading"><h3>{active}</h3>{bulk(q?'Matching grants':'Workspace',[...pages.values()].flat())}</div>
     {[...pages].map(([label,keys])=><details key={label} className="wp-group" open={!!q.trim()}><summary className="wp-group-toggle"><strong>{label}</strong><small>{keys.filter(k=>value.includes(k)).length} / {keys.length} selected</small></summary>
      {keys.length>1&&bulk('Select page',keys)}{keys.map(k=><label className="wp-grant" key={k}><input type="checkbox" checked={value.includes(k)} disabled={disabled} onChange={e=>onChange(selection(value,[k],e.target.checked))}/><span><strong>{permissionName(k)}</strong>{!/\.(view|read|open|view_assigned)$/.test(k)&&<em>Sensitive</em>}<small>{grantDescription(k)}</small>{dependencies(k).length>0&&<small>Requires {dependencies(k).map(permissionName).join(', ')}</small>}</span></label>)}
     </details>)}</>:<p className="wp-empty">No matching permissions.</p>}</section>
   </div></>}
  {tab==='History'&&<section><h3>Recorded role changes</h3>{!roleId?'Save the role before viewing its history.':events.length?events.map((e,i)=><p key={i}>{e}</p>):'No changes recorded in the latest 50 events.'}</section>}
  {tab==='Delegation'&&<p>Staff duties require an eligible target, current Owner nomination and operation and duration limits. Role grants alone do not authorize onward delegation. Ownership and credentials cannot be delegated.</p>}
  {tab==='Change review'&&<><p>{assigned} employees may be affected on their next authorized request.</p><p><strong>Add: </strong>{delta.map(permissionName).join(', ')||'None'}</p><p><strong>Remove: </strong>{removed.map(permissionName).join(', ')||'None'}</p></>}
  {inventory&&<><h3>Technical inventory</h3><input type="search" aria-label="Search technical inventory" value={advanced} onChange={e=>filter(e.target.value)}/>{resources.filter(r=>[r.workspace,r.label,r.route,...r.keys,...r.operations??[]].join(' ').toLowerCase().includes(advanced.toLowerCase())).map((r,i)=><details className="wp-group" key={i}><summary className="wp-group-toggle">{r.workspace} · {r.label}</summary><p>{r.status} · {r.route} · {r.keys.join(', ')} · {r.operations?.join(', ')}</p></details>)}</>}
 </section>;
}
function ScopeControls({value,onChange,disabled,selectable}:{selectable:(key:string)=>boolean;value:string[];onChange:(v:string[])=>void;disabled:boolean}){
 const groups=[['Leads','leads.view_assigned','leads.view_all'],['Synthetic coordination cases','cases.view_assigned','cases.view_all']];
 const setScope=(assigned:string,full:string,mode:'none'|'assigned'|'full')=>{
  const next=selection(value,mode==='none'?[assigned,full]:[mode==='full'?assigned:full],false);
  onChange(mode==='none'?next:selection(next,[mode==='full'?full:assigned],true));
 };
 return <section className="wa-panel"><p>Record scope controls affect visibility only. They do not grant create, update, assignment, export or other operation permissions. Unsupported workspaces remain governed by their existing resource and database policies.</p>{groups.map(([label,assigned,full])=>{const mode=value.includes(full)?'full':value.includes(assigned)?'assigned':'none';return <fieldset key={label} disabled={disabled||!selectable(assigned)||!selectable(full)}><legend>{label}</legend><label><input type="radio" name={'scope-'+label} checked={mode==='none'} onChange={()=>setScope(assigned,full,'none')}/>No access</label><label><input type="radio" name={'scope-'+label} checked={mode==='assigned'} onChange={()=>setScope(assigned,full,'assigned')}/>Assigned only</label><label><input type="radio" name={'scope-'+label} checked={mode==='full'} onChange={()=>setScope(assigned,full,'full')}/>Full workspace</label></fieldset>})}<p><small>WhatsApp, Email, Documents and organization registers use separate assignment or policy controls and are not changed by these selectors.</small></p></section>;
}

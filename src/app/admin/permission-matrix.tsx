'use client';
import {useState,useEffect} from 'react';
import {departments,departmentHref,moduleHref,leadPageAccess} from './command-navigation';
import {explicitPages,pageGrant,summaryPages} from '../../lib/admin/page-policy';
import {documentExplicit} from '../../lib/admin/document-operation-access';
import {resources} from './access-catalog';
import {assignable,selection,permissionName,grantDescription} from '../../lib/admin/staff-access';
import {pageDefault,roleDependencies} from '../../lib/admin/access-registry';
import './permissions.css';
// Presentation only. Preserve exact grant keys, including shared and scoped actions.
const matrixPages:{workspace:string;label:string;route:string;keys:string[]}[]=[];
for(const d of departments){
 for(const id of d.pages){
  const route=moduleHref(id),linked=resources.filter(r=>r.workspace===d.title&&r.route.split('&')[0]===route);
  const page=pageGrant(d.id+'/'+id),base=pageDefault(page,new Set<string>());
  const keys=[...new Set(linked.flatMap(r=>r.keys))].filter(k=>assignable.includes(k)&&k!==explicitPages&&k!==documentExplicit&&!k.startsWith('page:'));
  // An alternative shared scope is not a required action on an assigned-only page.
  const actions=Object.hasOwn(leadPageAccess,id)&&base
   ?keys.filter(k=>k===base||!k.endsWith('.view_all')):keys;
  if(actions.length)matrixPages.push({workspace:d.title,label:linked[0]?.label??id,route,keys:assignable.includes(page)?[page,...actions]:actions});
 }
 const summary=Object.entries(summaryPages).find(([area])=>area===d.id)?.[1];
 if(summary){const keys=assignable.filter(k=>roleDependencies(k,new Set([explicitPages])).includes(pageGrant(summary)));if(keys.length)matrixPages.push({workspace:d.title,label:'Overview',route:departmentHref(d.id),keys})}
}
const matrixKeys=new Set(matrixPages.flatMap(r=>r.keys));
export const changePermission=(v:string[],id:string,p:string,on:boolean)=>selection(v,[`${id}.${p}`],on);
export default function PermissionMatrix({value,onChange,disabled=false,roleId,baseline=[],assigned=0,allowed}:{value:string[];onChange:(v:string[])=>void;disabled?:boolean;roleId?:string;baseline?:string[];assigned?:number;allowed?:string[]}){
 const [q,search]=useState(''),[ws,select]=useState('Administration'),[tab,open]=useState('Permission Matrix'),[advanced,filter]=useState('');
 const [events,history]=useState<string[]>([]);useEffect(()=>{if(tab!=='History'||!roleId)return;const ac=new AbortController();history(['Loading history…']);void fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',signal:ac.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'role-history',id:roleId})}).then(async r=>{if(!r.ok)throw Error();const data=await r.json();if(!ac.signal.aborted)history(data.events.map((e:{created_at:string;added:string[]|null;removed:string[]|null})=>new Date(e.created_at).toLocaleString()+' · '+(e.added&&e.removed?'Added: '+(e.added.join(', ')||'none')+' · Removed: '+(e.removed.join(', ')||'none'):'Change recorded; historical grant details unavailable.')))}).catch(()=>{if(!ac.signal.aborted)history(['History unavailable.'])});return()=>ac.abort()},[tab,roleId]);
 const [orgReady,ready]=useState(false);useEffect(()=>{const ac=new AbortController();void fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',signal:ac.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'organization',op:'ready'})}).then(async r=>{if(r.ok){const x=await r.json();if(!ac.signal.aborted)ready(x.installed===true)}}).catch(()=>{});return()=>ac.abort()},[]);
  const selectable=(k:string)=>assignable.includes(k)&&(allowed?allowed.includes(k):true)&&(orgReady||!k.startsWith('org_'));
 const grants=new Set(value),dependencies=(k:string)=>roleDependencies(k,grants);
 const [workspaceQuery,findWorkspace]=useState(''),[warning,warn]=useState('');
 const delta=value.filter(k=>!baseline.includes(k)),removed=baseline.filter(k=>!grants.has(k));
 const tabs=['General','Permission Matrix','Record Scopes','Field Restrictions','Delegation','Effective Access','Change Review','History','Advanced Technical Inventory'];
 const inventory=tab==='Advanced Technical Inventory';
 const action=(k:string)=>k.slice(k.indexOf('.')+1);
 const title=(k:string)=>k.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
 const rows=matrixPages.map(r=>({...r,keys:r.keys.filter(k=>selectable(k)&&(!k.startsWith('page:')||grants.has(explicitPages)))})).filter(r=>r.keys.length);
 const spaces=[...new Set(rows.map(r=>r.workspace))].filter(w=>w.toLowerCase().includes(workspaceQuery.trim().toLowerCase()));
 const active=spaces.includes(ws)?ws:spaces[0];
 const workspace=rows.filter(r=>r.workspace===active);
 const keys=[...new Set(workspace.flatMap(r=>r.keys))];
 const pages=workspace.filter(r=>[r.label,...r.keys.flatMap(k=>[k,permissionName(k),grantDescription(k)])].join(' ').toLowerCase().includes(q.trim().toLowerCase()));
 const columns=[...new Set(keys.map(action))].sort((a,b)=>Number(/^(open|view|read)$/.test(b))-Number(/^(open|view|read)$/.test(a)));
 const count=(ids:string[])=>ids.filter(k=>grants.has(k)).length;
 function change(ids:string[],on:boolean){
  if(disabled)return;
  const next=selection(value,ids,on);
  if(next.some(k=>!grants.has(k)&&!selectable(k))){warn('A prerequisite is outside your reviewed permission ceiling.');return}
  const extra=on?next.filter(k=>!grants.has(k)&&!ids.includes(k)):value.filter(k=>!next.includes(k)&&!ids.includes(k));
  if(extra.length&&!confirm(`${on?'Also include prerequisites':'Also remove dependent permissions'}: ${extra.map(permissionName).join(', ')}?`))return;
  warn('');onChange(next);
 }
 function check(k:string,label:string){return <label key={k} title={permissionName(k)+' · '+grantDescription(k)}><input type="checkbox" aria-label={label+' · '+permissionName(k)} checked={grants.has(k)} disabled={disabled} onChange={e=>change([k],e.target.checked)}/></label>}
 const switches=[explicitPages,documentExplicit].filter(selectable);
 const extraKeys=assignable.filter(k=>selectable(k)&&!switches.includes(k)&&(!matrixKeys.has(k)||k.startsWith('page:')&&!grants.has(explicitPages)));
 return <section className="wp-matrix">
  <div className="wp-heading"><span>{assigned} employees · {delta.length} additions · {removed.length} removals</span><strong role="status">{value.length} selected</strong></div>
  <nav aria-label="Role configuration" className="iam-tabs">{tabs.map(t=><button type="button" key={t} aria-pressed={t===tab} onClick={()=>open(t)}>{t}</button>)}</nav>
  {warning&&<p role="alert">{warning}</p>}
  {tab==='General'&&<><p>Saving alone resets approval. Approval and employee assignment are separate. Restriction switches narrow access and are excluded from bulk selection.</p>{switches.map(k=><div key={k}>{check(k,'Restrictions')} {permissionName(k)} · {grantDescription(k)}</div>)}</>}
  {tab==='Record Scopes'&&<ScopeControls value={value} onChange={onChange} disabled={disabled} selectable={selectable}/>}
  {tab==='Field Restrictions'&&<p>Staff mobile and session indicators are Owner-only. Linked synthetic enquiries require enquiry read access. No generic medical, financial, document or contact unmask grant exists.</p>}
  {tab==='Effective Access'&&<><p>Role preview only. Account status, page restrictions, exceptions and resource assignments still apply.</p>{value.length?value.map(k=>{const missing=dependencies(k).filter(d=>!grants.has(d));return <p key={k}>{permissionName(k)} · {!selectable(k)?'Protected or unavailable':missing.length?'Missing '+missing.map(permissionName).join(', '):'Role prerequisites met'}</p>}):'No role grants.'}</>}
  {tab==='Permission Matrix'&&<>
   <div className="wr-bar"><input type="search" aria-label="Find workspace" placeholder="Find workspace" value={workspaceQuery} onChange={e=>findWorkspace(e.target.value)}/><select aria-label="Workspace" value={active??''} onChange={e=>{select(e.target.value);search('')}}>{spaces.map(w=><option key={w}>{w}</option>)}</select><input type="search" placeholder="Search pages or actions" aria-label="Search pages or actions" value={q} onChange={e=>search(e.target.value)}/></div>
   <div className="wr-bar"><strong>{count(keys)} of {keys.length} in workspace</strong><button disabled={disabled||!keys.length||count(keys)===keys.length} onClick={()=>{if(confirm(`Grant all applicable permissions in ${active}, including pages hidden by search?`))change(keys,true)}}>Grant all in workspace</button><button disabled={disabled||!count(keys)} onClick={()=>{if(confirm(`Revoke all applicable permissions in ${active}, including pages hidden by search?`))change(keys,false)}}>Revoke all in workspace</button></div>
   <p>Shared grants update every linked row. Page restrictions and resource assignments still apply. Hover over a checkbox for details.</p>
   {pages.length?<div className="wr-scroll" tabIndex={0} role="region" aria-label="Page permissions"><table><thead><tr><th scope="col">Page</th>{columns.map(a=><th key={a} scope="col">{title(a)}</th>)}</tr></thead><tbody>{pages.map(r=>{
    const n=count(r.keys);
    return <tr key={r.route}><th scope="row">{r.label}<small>{n}/{r.keys.length} <button disabled={disabled} onClick={()=>change(r.keys,n!==r.keys.length)} aria-label={`${n===r.keys.length?'Clear':'Select all'} · ${r.label}`}>{n===r.keys.length?'Clear':'All'}</button></small></th>{columns.map(a=>{const cell=r.keys.filter(k=>action(k)===a);return <td key={a}>{cell.length?cell.map(k=><span key={k}>{check(k,r.label)}{cell.length>1&&permissionName(k)}</span>):'—'}</td>})}</tr>
   })}</tbody></table></div>:<p>No matching pages in the reviewed scope.</p>}
  </>}
  {inventory&&<><h3>Additional registered grants &amp; page restrictions</h3>{extraKeys.filter(k=>(k+' '+permissionName(k)).toLowerCase().includes(advanced.toLowerCase())).map(k=><div key={k}>{check(k,'Technical inventory')} {permissionName(k)} · {k}</div>)}</>}
  {tab==='History'&&<section><h3>Recorded role changes</h3>{!roleId?'Save the role before viewing its history.':events.length?events.map((e,i)=><p key={i}>{e}</p>):'No changes recorded in the latest 50 events.'}</section>}
  {tab==='Delegation'&&<p>Staff duties require an eligible target, current Owner nomination and operation and duration limits. Role grants alone do not authorize onward delegation. Ownership and credentials cannot be delegated.</p>}
  {tab==='Change Review'&&<><p>{assigned} employees may be affected on their next authorized request.</p><p><strong>Add: </strong>{delta.map(permissionName).join(', ')||'None'}</p><p><strong>Remove: </strong>{removed.map(permissionName).join(', ')||'None'}</p></>}
  {inventory&&<><h3>Technical inventory</h3><input type="search" aria-label="Search technical inventory" value={advanced} onChange={e=>filter(e.target.value)}/>{resources.filter(r=>[r.workspace,r.label,r.route,...r.keys,...r.operations??[]].join(' ').toLowerCase().includes(advanced.toLowerCase())).map((r,i)=><details className="wp-group" key={i}><summary className="wp-group-toggle">{r.workspace} · {r.label}</summary><p>{r.status} · {r.route} · {r.keys.join(', ')} · {r.operations?.join(', ')}</p></details>)}</>}
 </section>;
}
function ScopeControls({value,onChange,disabled,selectable}:{selectable:(key:string)=>boolean;value:string[];onChange:(v:string[])=>void;disabled:boolean}){
 const groups=[['Leads','leads.view_assigned','leads.view_all'],['Synthetic coordination cases','cases.view_assigned','cases.view_all']];
 const setScope=(assigned:string,full:string,mode:'none'|'assigned'|'full')=>{
  if(mode==='none'){onChange(selection(value,[assigned,full],false));return}
  const next=selection(value,[mode==='full'?full:assigned],true);
  onChange(selection(next,[mode==='full'?assigned:full],false));
 };
 return <section className="wa-panel"><p>Record scope controls affect visibility only. They do not grant create, update, assignment, export or other operation permissions. Unsupported workspaces remain governed by their existing resource and database policies.</p>{groups.map(([label,assigned,full])=>{const mode=value.includes(full)?'full':value.includes(assigned)?'assigned':'none';return <fieldset key={label} disabled={disabled||!selectable(assigned)||!selectable(full)}><legend>{label}</legend><label><input type="radio" name={'scope-'+label} checked={mode==='none'} onChange={()=>setScope(assigned,full,'none')}/>No access</label><label><input type="radio" name={'scope-'+label} checked={mode==='assigned'} onChange={()=>setScope(assigned,full,'assigned')}/>Assigned only</label><label><input type="radio" name={'scope-'+label} checked={mode==='full'} onChange={()=>setScope(assigned,full,'full')}/>Full workspace</label></fieldset>})}<p><small>WhatsApp, Email, Documents and organization registers use separate assignment or policy controls and are not changed by these selectors.</small></p></section>;
}

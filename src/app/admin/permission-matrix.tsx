'use client';
import {useState,useEffect} from 'react';
import {departments,departmentHref,moduleHref,leadPageAccess,doctorPortalGroup} from './command-navigation';
import {explicitPages,pageGrant,summaryPages} from '../../lib/admin/page-policy';
import {documentExplicit} from '../../lib/admin/document-operation-access';
import {resources} from './access-catalog';
import {assignable,selection,permissionName,grantDescription} from '../../lib/admin/staff-access';
import {pageDefault,roleDependencies} from '../../lib/admin/access-registry';
import './permissions.css';
import {scopedRegister} from '../../lib/admin/ems-access';
// Presentation only. Preserve exact grant keys, including shared and scoped actions.
const matrixPages:{workspace:string;label:string;route:string;keys:string[]}[]=[];
for(const d of departments){
 for(const id of d.pages){
  const route=moduleHref(id),linked=resources.filter(r=>r.workspace===d.title&&r.route.split('&')[0]===route);
  const page=pageGrant(d.id+'/'+id),base=pageDefault(page,new Set<string>());
  const patient=['cases.view_all','cases.view_assigned','cases.assign','cases.update','cases.stage','cases.close','cases.review','cases.history_assignments'];
  const direct=assignable.filter(k=>id==='patient-cases'?patient.includes(k):id==='documents-registry'?k.startsWith('document_ops.'):id.startsWith('org-')?k.startsWith('org_')&&roleDependencies(k,new Set([explicitPages])).includes(page):k.startsWith(id+'.'));
  if(id==='leads-all')direct.push('leads.create','leads.bulk_assign');
  if(id==='leads-mine')direct.push('leads.bulk_assign');
  const keys=[...new Set([...linked.flatMap(r=>r.keys),...direct])].filter(k=>assignable.includes(k)&&(k!=='leads.create'||id==='leads-all')&&k!==explicitPages&&k!==documentExplicit&&!k.startsWith('page:')&&!(id==='cases'&&patient.includes(k)));
  // An alternative shared scope is not a required action on an assigned-only page.
  const actions=Object.hasOwn(leadPageAccess,id)&&base
   ?keys.filter(k=>k===base||!k.endsWith('.view_all')):keys;
  if(actions.length)matrixPages.push({workspace:d.title,label:linked[0]?.label??id.replaceAll('-',' ').replace(/^./,c=>c.toUpperCase()),route,keys:assignable.includes(page)?[page,...actions]:actions});
 }
 const summary=Object.entries(summaryPages).find(([area])=>area===d.id)?.[1];
 if(summary){const keys=assignable.filter(k=>roleDependencies(k,new Set([explicitPages])).includes(pageGrant(summary)));if(keys.length)matrixPages.push({workspace:d.title,label:'Overview',route:departmentHref(d.id),keys})}
}
if(assignable.includes('dashboard.read')&&!matrixPages.some(row=>row.keys.includes('dashboard.read')))matrixPages.push({workspace:'Central Command Centre',label:'Dashboard',route:'/admin',keys:['dashboard.read']});
for(const resource of resources.filter(r=>r.route==='/admin/account'||r.group==='Staff security')){
 const keys=resource.keys.filter(k=>assignable.includes(k)&&!matrixPages.some(row=>row.keys.includes(k)));
 if(keys.length)matrixPages.push({workspace:resource.workspace,label:resource.label,route:resource.route+'#'+resource.group,keys});
}
const scopes=[['Leads','leads.view_assigned','leads.view_all'],['Patient coordination','cases.view_assigned','cases.view_all'],['Inbox','whatsapp-inbox.assigned','whatsapp-inbox.all']];
const restrictions=[explicitPages,documentExplicit];
for(const key of assignable){
 if(restrictions.includes(key)||matrixPages.some(r=>r.keys.includes(key)))continue;
 const resource=resources.find(r=>r.keys.includes(key)&&!['Compatibility','Operations'].includes(r.group)&&r.workspace!=='Page access');
 const area=key.split('.')[0],page=key.startsWith('page:')?area.slice(5):'';
 const department=departments.find(d=>d.id===page.split('/')[0]||d.pages.includes(area));
 const [workspace,label]=area==='document_ops'?['Document Management','Document registry']:area==='campaign_ops'?['WhatsApp','Campaigns']:area==='cases'?['Patient Operations','Patient coordination']:area==='leads'?['Leads','Lead records']:area.startsWith('org_')?['Administration','Organization']:page? [department?.title??'Security',page.split('/').at(-1)!.replaceAll('-',' ')]:[department?.title??resource?.workspace??'Administration',resource?.label??area.replace(/[-_]/g,' ')];
 const match=matrixPages.find(r=>r.workspace===workspace&&r.label.toLowerCase()===label.toLowerCase());
 if(match)match.keys.push(key);else matrixPages.push({workspace,label,route:workspace+'#'+label,keys:[key]});
}
export const changePermission=(v:string[],id:string,p:string,on:boolean)=>selection(v,[`${id}.${p}`],on);
export default function PermissionMatrix({value,onChange,disabled=false,owner=false,roleId,baseline=[],assigned=0,allowed}:{value:string[];onChange:(v:string[])=>void;disabled?:boolean;owner?:boolean;roleId?:string;baseline?:string[];assigned?:number;allowed?:string[]}){
 const [q,search]=useState(''),[ws,select]=useState('Administration');
 const [orgReady,ready]=useState(false);useEffect(()=>{const ac=new AbortController();void fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',signal:ac.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'organization',op:'ready'})}).then(async r=>{if(r.ok){const x=await r.json();if(!ac.signal.aborted)ready(x.installed===true)}}).catch(()=>{});return()=>ac.abort()},[]);
 const ceiling=new Set(allowed);
 const selectable=(k:string)=>k!=='cases.update'&&assignable.includes(k)&&(!allowed||ceiling.has(k))&&(orgReady||!k.startsWith('org_'));
 const forceExplicit=!owner&&assigned===0&&allowed?.includes(explicitPages)===true;
 const draft=forceExplicit&&!value.includes(explicitPages)?[...value,explicitPages]:value;
 const grants=new Set(draft);
 if(grants.has('cases.update'))for(const k of ['cases.stage','cases.review','cases.close'])grants.add(k);
 const [workspaceQuery,findWorkspace]=useState(''),[warning,warn]=useState('');
 const delta=value.filter(k=>!baseline.includes(k)),removed=baseline.filter(k=>!grants.has(k));
 const action=(k:string)=>{const a=k.slice(k.indexOf('.')+1);return a==='read'?'view':a==='update'?'edit':a};
 const labels:Record<string,string>={read:'View',view:'View',write:'Write',edit:'Edit',update:'Update',audit:'View audit'};
 const title=(k:string)=>labels[k]??k.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
 const rows=matrixPages.map(r=>({...r,keys:r.keys.filter(k=>selectable(k)&&k!=='whatsapp-inbox.send'&&!(scopedRegister(k.split('.')[0])&&/\.(write|selected)$/.test(k))&&(!k.startsWith('page:')||grants.has(explicitPages))&&
  (owner||!allowed||roleDependencies(k,ceiling).every(selectable)&&(!k.startsWith('page:')||selection(draft,[k],true).every(x=>grants.has(x)||selectable(x)))))})).filter(r=>r.keys.length);
 const spaces=[...new Set(rows.map(r=>r.workspace))].filter(w=>w.toLowerCase().includes(workspaceQuery.trim().toLowerCase()));
 const active=spaces.includes(ws)?ws:spaces[0];
 const workspace=rows.filter(r=>r.workspace===active);
 const keys=[...new Set(workspace.flatMap(r=>r.keys))];
 const pages=workspace.filter(r=>[r.label,...r.keys.flatMap(k=>[k,permissionName(k),grantDescription(k)])].join(' ').toLowerCase().includes(q.trim().toLowerCase()));
 const columns=['open','view','create','edit','write','delete'].filter(a=>keys.some(k=>action(k)===a));
 const count=(ids:string[])=>ids.filter(k=>grants.has(k)).length;
 function apply(next:string[],ids:string[],on:boolean){
  if(disabled)return;
  // Keep persisted narrowing markers. A canceled new grant must not leave a marker behind.
  for(const marker of draft)if(marker.endsWith('.selected')&&!next.includes(marker)&&
   (baseline.includes(marker)||next.includes(marker.replace(/\.selected$/,'.read'))))next.push(marker);
  const touched=new Set([...ids,...draft.filter(k=>!next.includes(k))].map(k=>k.split('.')[0]).filter(scopedRegister));
  for(const m of touched){
   const write=m+'.write';
   if(!next.includes(write)||!selectable(write)||!draft.some(k=>k.startsWith(m+'.')&&!next.includes(k)))continue;
   const remaining=new Set(next);
   if(!next.some(k=>roleDependencies(k,remaining).includes(write)))next=next.filter(k=>k!==write);
  }
  if(on)for(const k of [...ids,...next.filter(x=>!grants.has(x))]){
   const m=k.split('.')[0];
   if(!scopedRegister(m)||m==='cases'&&['assign','view_all','view_assigned','stage','review','close','history_assignments'].includes(k.split('.')[1])||!next.includes(m+'.read')||!selectable(m+'.selected'))continue;
   if(!next.includes(m+'.selected')&&(!draft.includes(m+'.read')||k!==m+'.read'||!owner&&ceiling.has(m+'.selected')))next.push(m+'.selected');
  }
  if(on&&next.includes('page:document-management/documents-registry.open')&&!next.includes(documentExplicit)&&!owner&&ceiling.has(documentExplicit))next.push(documentExplicit);
  const scope=scopes.find(([label,a,b])=>label==='Inbox'&&[a,b].some(k=>next.includes(k)!==grants.has(k)&&!ids.includes(k)));
  if(scope&&!(next.includes(scope[1])&&!grants.has(scope[2])))return warn(`Choose ${scope[0]} record access first. No changes made.`);
  if(draft.some(k=>!next.includes(k)&&k!=='cases.update'&&(!selectable(k)||restrictions.includes(k)&&!ids.includes(k))))return warn('This change would remove a protected permission or restriction.');
  if(next.some(k=>!grants.has(k)&&!selectable(k))){warn('A prerequisite is outside your reviewed permission ceiling.');return}
  const extra=on?next.filter(k=>!grants.has(k)&&!ids.includes(k)):value.filter(k=>!next.includes(k)&&!ids.includes(k));
  warn(extra.length?(on?'Also selected: ':'Also removed: ')+extra.map(permissionName).join(', '):'');onChange(next);
 }
 function change(ids:string[],on:boolean){apply(selection(draft,ids,on),ids,on)}
 function bulk(ids:string[],on:boolean){
  const actions=on?[...bulkKeys(ids),...(scopes.filter(([,a,b])=>ids.includes(a)||ids.includes(b)).map(([label,a,b])=>grants.has(b)||label!=='Inbox'&&!ids.includes(a)&&ids.includes(b)?b:a))]:ids.filter(k=>!restrictions.includes(k));
  const next=selection(draft,actions,on);
  const altered=scopes.find(([label,a,b])=>label==='Inbox'&&on&&[a,b].some(k=>next.includes(k)!==grants.has(k)));
  if(altered&&!(next.includes(altered[1])&&!grants.has(altered[2])))return warn(`Choose the ${altered[0]} record scope first. Some actions require broader access. No changes made.`);
  apply(next,actions,on);
 }
 const bulkKeys=(ids:string[])=>ids.filter(k=>!k.startsWith('email-accounts.assign')&&!restrictions.includes(k)&&!scopes.some(([,a,b])=>k===a||k===b));
 const moduleActions=bulkKeys(keys);
 function level(ids:string[],label:string,group:string){
  const applicable=scopes.filter(([,a,b])=>ids.includes(a)||ids.includes(b));
  // Full describes actions, never promotion from assigned to workspace-wide data.
  const selectedScopes=applicable.map(([label,a,b])=>grants.has(b)||label!=='Inbox'&&!ids.includes(a)&&ids.includes(b)?b:a);

  const full=[...bulkKeys(ids),...selectedScopes];
  if(!full.length)return null;
  const legacyDrive=ids.some(k=>k.startsWith('document_ops.'))&&!grants.has(documentExplicit);
  const reads=ids.filter(k=>k.endsWith('.read')&&scopedRegister(k.split('.')[0]));
  const registers=reads.length>0&&ids.every(k=>k.startsWith('page:')||reads.includes(k.split('.')[0]+'.read'));
  const writes=reads.map(k=>k.replace(/\.read$/,'.write'));
  const viewOnly=registers&&reads.every(k=>grants.has(k)&&grants.has(k.replace(/\.read$/,'.selected')))&&
   !writes.some(k=>grants.has(k))&&ids.every(k=>grants.has(k)===(reads.includes(k)||k.startsWith('page:')));
  const status=full.every(k=>grants.has(k))?'full':viewOnly?'view':legacyDrive||ids.some(k=>grants.has(k))||writes.some(k=>grants.has(k))?'custom':'none';
  return <select aria-label={label+' access'} disabled={disabled} value={status} onChange={e=>{
   const mode=e.target.value;
   if(registers&&mode==='custom'&&status!=='full')return warn('Select individual actions below. No additional permissions selected.');
   if(registers&&(mode==='view'||mode==='custom')){
    const keep=ids.filter(k=>k.startsWith('page:')||reads.includes(k));
    const clear=[...ids.filter(k=>!keep.includes(k)),...writes.filter(k=>grants.has(k))];
    const next=selection(selection(draft,clear,false),reads,true);
    for(const read of reads){
     const marker=read.replace(/\.read$/,'.selected');
     if(!next.includes(marker))next.push(marker);
    }
    apply(next,ids,true);
    return;
   }
   if(mode==='custom'){
     if(ids.includes('whatsapp-campaigns.view')&&ids.every(k=>k.startsWith('whatsapp-campaigns.')||k==='page:whatsapp/whatsapp-campaigns.open')){
      apply(selection(selection(draft,ids,false),['whatsapp-campaigns.view'],true),ids,true);
     }else warn('Select or clear individual actions below.');
     return
   }
   const on=mode==='full';
   const next=selection(draft,on?full:ids,on);
   if(on&&scopes.some(([label,a,b])=>label==='Inbox'&&!grants.has(b)&&next.includes(b)))return warn('This operation needs a wider record scope. Your current scope has not changed.');
   if(!on&&legacyDrive&&!next.includes(documentExplicit))next.push(documentExplicit);


   if(on&&full.some(k=>!next.includes(k)))return warn('Some actions are outside the reviewed scope.');
   apply(next,ids,on);
  }}><option value="none">No Access</option><option value="custom">Custom Access</option>{registers&&<option value="view">View only</option>}<option value="full">Full Access</option></select>;
 }
 function check(k:string,label:string){return <label key={k} title={permissionName(k)+' · '+grantDescription(k)}><input type="checkbox" aria-label={label+' · '+permissionName(k)} checked={grants.has(k)} disabled={disabled} onChange={e=>change([k],e.target.checked)}/></label>}

 const contextual=scopes.filter(([label,a,b])=>label==='Inbox'&&(keys.includes(a)||keys.includes(b)));
 function setScope(a:string,b:string,key:string){
  const next=selection(key?selection(draft,[key],true):draft,[a,b].filter(k=>k!==key&&grants.has(k)),false);
  if(key&&!next.includes(key))return warn('This scope requires additional permissions.');
  apply(next,[a,b],false);
 }
 return <section className="wp-matrix">
  {active==='Doctor Management'&&<details><summary>{doctorPortalGroup} · Owner only</summary>{resources.filter(r=>r.workspace===active&&r.group===doctorPortalGroup).map(r=><p key={r.route}>{r.label} · Protected, not delegated by Full or Custom access</p>)}<p>Portal User Management · Owner only</p><ul>{['Read accounts, eligibility and history','Create accounts and manage invitations','Suspend, reinstate or permanently deactivate','Revoke external sessions','Preview lifecycle and grant or revoke TEST access'].map(label=><li key={label}>{label}</li>)}</ul></details>}
  {active==='Hospital Management'&&<details><summary>05 · Portal &amp; Communications — Owner only</summary>{resources.filter(r=>r.workspace===active&&r.group==='05 · Portal & Communications').map(r=><p key={r.route}>{r.label} · Protected, not delegated by Full or Custom access</p>)}</details>}
  <div className="wp-heading"><span>{assigned} employees · {delta.length} additions · {removed.length} removals</span><strong role="status">{value.length} selected</strong></div>
  {warning&&<p role="alert">{warning}</p>}
   <div className="wr-bar"><input type="search" aria-label="Find module" placeholder="Find module" value={workspaceQuery} onChange={e=>findWorkspace(e.target.value)}/><select aria-label="Module" value={active??''} onChange={e=>{select(e.target.value);search('')}}>{spaces.map(w=><option key={w}>{w}</option>)}</select><input type="search" placeholder="Search pages or actions" aria-label="Search pages or actions" value={q} onChange={e=>search(e.target.value)}/></div>
   <div className="wr-bar"><strong>{count(moduleActions)} of {moduleActions.length} workspace actions</strong>{level(keys,active??'Workspace','module:'+active)}<button disabled={disabled||count(moduleActions)===moduleActions.length} onClick={()=>bulk(keys,true)}>Select All</button><button disabled={disabled||!count(moduleActions)} onClick={()=>bulk(keys,false)}>Clear actions</button></div>

   <div className="wr-bar">{contextual.map(([label,a,b])=><label key={a}>{label} · Records <select disabled={disabled} value={grants.has(b)?b:grants.has(a)?a:''} onChange={e=>setScope(a,b,e.target.value)}><option value="">No access</option>{(keys.includes(a)||grants.has(a))&&<option value={a}>Assigned only</option>}{(keys.includes(b)||grants.has(b))&&<option value={b}>{label==='Inbox'?'Entire inbox':'All authorized records'}</option>}</select></label>)}</div>
   {value.some(k=>!assignable.includes(k))&&<p role="status">This role includes permissions outside this editor. They are retained. If the server cannot validate them, saving is blocked.</p>}
   <p>Shared actions affect linked pages. Module buttons include pages hidden by search.</p>
   {pages.length?<div className="wr-scroll" tabIndex={0} role="region" aria-label="Page permissions"><table><thead><tr><th scope="col">Page</th>{columns.map(a=><th key={a} scope="col">{title(a)}</th>)}</tr></thead><tbody>{pages.map(r=>{
    const actions=bulkKeys(r.keys),n=count(actions);
    const more=r.keys.filter(k=>!columns.includes(action(k))&&!scopes.some(([,a,b])=>k===a||k===b));
    return <tr key={r.route}><th scope="row">{r.label}{actions.length>0&&<small>{n}/{actions.length} <button disabled={disabled} onClick={()=>bulk(r.keys,n!==actions.length)} aria-label={`${n===actions.length?'Clear':'Select all'} · ${r.label}`}>{n===actions.length?'Clear':'All'}</button></small>}
     {level(r.keys,r.label,r.route)}
     {!!more.length&&<details><summary>More actions ({count(more)}/{more.length})</summary>{more.map(k=><div key={k}>{check(k,r.label)} {permissionName(k)}</div>)}</details>}
    </th>{columns.map(a=>{const cell=r.keys.filter(k=>action(k)===a);return <td key={a}>{cell.length?cell.map(k=><span key={k}>{check(k,r.label)}{cell.length>1&&permissionName(k)}</span>):'—'}</td>})}</tr>
   })}</tbody></table></div>:<p>No matching pages in the reviewed scope.</p>}
 </section>;
}

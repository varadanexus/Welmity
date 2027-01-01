'use client';
import {Badge,Card,Icon,initials,stamp,Timeline,Metric,EmptyState} from '@/components/portal/ui';
import {navigation,statusLabel,nameOf,type Row} from './navigation';
import {label,pages} from '@/lib/partner';
export const area=(id:string)=>(pages as Record<string,string>)[id]||label(id);
export function Managers({d,go}:{d:Row;go:(id:string)=>void}){
 return <Card title="Relationship manager">{d.overview?.managers?.map((m:Row,i:number)=><div className="ep-row" key={i}><strong>{m.display_name}</strong>{m.is_primary&&<Badge>Primary</Badge>}</div>)??<p>No assigned contact is available in this workspace.</p>}
 {d.scope.site&&!d.test&&<button onClick={()=>go('contact')}><Icon name="chat"/>Contact via WELMITY</button>}</Card>;
}
export function Identity({d}:{d:Row}){
 const g=d.scope,o=d.overview;
 return <section className="pc-banner"><div className="ep-tools"><span className="ep-avatar">{initials(g.name||g.organization_name||'W')}</span><div><small>{g.site?'Hospital':'Organization'} · {g.branch_name||'Authorized workspace'}</small><h2>{g.name||g.organization_name}</h2></div></div>
 <div className="ep-tools"><Badge>{d.test?'TEST · Practice access':'Portal access · Active'}</Badge>{o&&<><span>Registration · {statusLabel(o.registration)}</span><span>Verification · {o.verification==null?'Unavailable':o.verification?'Verified':'Not verified'}</span><span>Partnership · {statusLabel(o.partnership)}</span><span>Publication · {o.published?'Published':'Not published'}</span></>}</div></section>;
}
export default function Dashboard({d,go}:{d:Row;go:(id:string)=>void}){
 const g=d.scope,o=d.overview,m=d.metrics,rows:Row[]=d.requests||[],available=navigation(g).flatMap(s=>s.items).filter(i=>!i.reason);
 const states:[string,number][] =m&&!m.more?[['Drafts',m.drafts],['In review',m.pending],['Corrections',m.corrections],['Approved',m.approved],['Declined',m.declined]]:[];
 const total=states.reduce((sum,[,n])=>sum+n,0);
 const grants:Row[]=d.scopes||[];
 const renewals=[...(d.credentials||[]),...(d.agreements||[])].filter(x=>x.alert);
 return <div className="ep-stack">
  <div className="ep-row"><strong>Welcome back, {d.display||d.email}</strong><small>Access ends {stamp(g.expires_at)}</small></div><Identity d={d}/>
   <div className="pc-kpi">{[['In review',m?.more?null:m?.pending,'clock'],['Needs correction',m?.more?null:m?.corrections,'file'],['Affiliated doctors',o?.affiliated_doctors,'doctor'],['Departments',o?.departments,'hospital']].map(([title,n,icon])=><Metric key={title as string} label={title as string} value={n??'—'} detail={n==null?'Not available':undefined} icon={icon as string}/>)}</div>
  <div className="ep-tools">{available.filter(i=>['actions','profile','invite','contact','files','account'].includes(i.id)).map(i=><button key={i.id} className={i.id==='actions'?'ep-primary':''} onClick={()=>go(i.id)}>{i.title}<Icon name="arrow"/></button>)}</div>
  <div className="ep-grid">
   <Card title="Profile completeness" action={available.some(i=>i.id==='profile')&&<button onClick={()=>go('profile')}>View profile</button>}>
    {d.completed==null?<p>Profile fields are not available for this workspace.</p>:<div className="ep-tools"><div className="pc-ring" style={{background:`conic-gradient(var(--sea) ${d.completed/9*100}%,#dfecee 0)`}}><strong>{Math.round(d.completed/9*100)}%</strong></div><div>{d.completed} of 9 fields populated<small>Optional fields are included; this does not confirm verification.</small></div></div>}
    <h3>Authorized network</h3><p>{grants.length===100?'First 100 · ':''}{grants.filter(x=>x.site).length} branches · {grants.filter(x=>!x.site).length} organizations</p><small>{nameOf(g)}</small>
   </Card>
   <Card title="My requests" action={<button onClick={()=>go('notifications')}>Updates</button>}>{states.length?states.map(([title,n])=><div className="pc-bar" key={title}><span>{title}</span><progress aria-label={title} max={total||1} value={n}/><b>{n}</b></div>):<p>{m?.more?'More than 500 requests. Open the register for details.':'Select a branch to see requests.'}</p>}</Card>
   <Card title="Recent activity"><Timeline items={rows.slice(0,5).map(x=>({title:(d.test?'TEST · ':'')+area(x.area)+' · '+statusLabel(x.state),date:x.happened}))}/></Card>
   <Card title="Renewal watch"><p>Accreditations & licences · {g.rights.includes('profile')&&!d.test&&g.site?`${d.credentials?.length??0} shown (up to 40)`:'Unavailable'}</p><p>Agreements · {g.rights.includes('contracts')&&g.site?`${d.agreements?.length??0} shown (up to 30)`:'Unavailable'}</p>{renewals.slice(0,6).map((x,i)=><p key={i}>{x.kind||x.agreement_type} · <Badge>{x.alert}</Badge></p>)}{!renewals.length&&<small>No alerts in the available records.</small>}</Card>
   <Card title="Specialty coverage">{d.specialties?.length?<div className="ep-tools">{d.specialties.slice(0,12).map((s:string)=><Badge key={s}>{s}</Badge>)}</div>:<p>No specialty information available.</p>}</Card>
   <Managers d={d} go={go}/>
    <Card title="Action centre">{rows.filter(x=>['Draft','Correction'].includes(x.state)).slice(0,4).map(x=><div className="ep-row" key={x.id}><Badge>{d.test?'TEST · ':''}{x.state}</Badge><button onClick={()=>go(x.area)}>{area(x.area)} →</button></div>)}{!rows.some(x=>['Draft','Correction'].includes(x.state))&&<EmptyState title="No action is required">Your authorized submissions are up to date.</EmptyState>}<p>Review drafts and requested corrections across your authorized submissions.</p><button onClick={()=>go('actions')}>Review all requests</button></Card>
  </div>
 </div>;
}
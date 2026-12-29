import Link from 'next/link';
import {useEffect,useState} from 'react';
import {allowedPage} from '../../lib/admin/page-policy';
import {leadScopeForMetric} from '../../lib/admin/kpi-authorization';
import Icon from './command-icons';
import DepartmentOverview from './department-overview';
import {MailControls} from './outbound';
import {departmentHref,canRead,moduleHref,type CommandActor,type Department} from './command-navigation';
import {destination,directory,persist,preferences,type Preferences,type View} from './command-preferences';
import {useCommandPart} from './command-data';
import './command-dashboard.css';

type Employee=CommandActor&{leadScope:string};
const quick=[['leads-overview','Leads'],['enquiries','Enquiries'],['cases','Cases'],['hospitals','Hospitals'],['doctors','Doctors'],['referrals','Referrals'],['users','Users'],['settings','Settings']];
const views:View[]=['Dashboard','Grid','List'];
const toggle=(ids:string[],id:string)=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id];
const format=new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'});

export default function CommandHome({actor,workspace}:{actor:Employee;workspace:string}){
 const items=directory(actor);
 if(workspace==='command')return <Dashboard actor={actor} items={items}/>;
 const department=items.find(d=>d.id===workspace);
 return department?<DepartmentOverview actor={actor} department={department}/>:<section className="wc-home"><div className="wc-empty"><h1>Workspace not available</h1><p>Access is controlled by your assigned role.</p><Link href="/admin" prefetch={false}>Return to Command Centre →</Link></div></section>;
}

function Dashboard({actor,items}:{actor:Employee;items:Department[]}){
 const [prefs,set]=useState(()=>preferences(actor));
 const [query,search]=useState(''),[filter,choose]=useState(''),[revision,refresh]=useState(0);
 useEffect(()=>{const value=preferences(actor);set(value);persist(actor,value)},[actor]);
 function update(change:Partial<Preferences>){const next={...prefs,...change};set(next);persist(actor,next)}
 const {pins,closed,view,recent}=prefs;
 const ordered=(ids:string[])=>ids.flatMap(id=>items.filter(d=>d.id===id));
 const move=(index:number,delta:number)=>{
  const next=[...pins];next.splice(index,1);next.splice(index+delta,0,pins[index]);update({pins:next});
 };
 const access=(id:string)=>items.some(d=>d.id===id);
 const scope=!actor.qa_account&&canRead(actor,'dashboard')?actor.leadScope:'';
 const work=useCommandPart(access('leads')?scope:'','work',revision);
 const audit=actor.is_owner&&canRead(actor,'audit');
 const security=!actor.qa_account&&allowedPage(actor,'security/activity');
 const activity=useCommandPart(audit||security?scope:'','activity',revision);
 const ownerInbox=actor.is_owner&&canRead(actor,'whatsapp-inbox');
 const inbox=useCommandPart(ownerInbox?scope:'','inbox',revision);
 const eventsHref=audit?moduleHref('audit'):'/admin/security/activity';
 const metrics:{id:string;title:string;href:string;value:number|string;note:string}[]=[];
 const add=(id:string,title:string,href:string,value:number|undefined,note:string)=>{
  if(value!==undefined&&access(id))metrics.push({id,title,href,value,note});
 };
 add('leads','New leads',moduleHref(work?.assigned?'leads-mine':'leads-new'),work?.leads,work?.assigned?'Assigned to you':'Incoming enquiries');
 add('follow-up-centre','Follow-ups today',moduleHref('leads-followups'),work?.today,leadScopeForMetric(actor,'followups')==='assigned'?'Assigned · IST':'Due today · IST');
 add('call-management','Open callbacks',moduleHref(canRead(actor,'leads-all')?'leads-all':'leads-mine'),work?.calls,'Phone requests');
 add('whatsapp','Unread chats',moduleHref('whatsapp-inbox'),inbox?.unread,'WhatsApp · Inbox enabled');
 add('administration','Account checks',moduleHref('users'),activity?.pending,'Email or password pending');
 add('security','Security events','/admin/security/activity',activity?.alerts,'Selected alerts · 24 hours');
 const actions=quick.filter(([id])=>canRead(actor,id));
 const categories=[...new Set(items.map(d=>d.category))];
 const term=query.toLowerCase().trim();
 const results=items.filter(d=>(!filter||filter===d.category||filter==='pins'&&pins.includes(d.id)||filter==='recent'&&recent.includes(d.id))&&`${d.title} ${d.description} ${d.category}`.toLowerCase().includes(term));
 const waiting=scope&&((access('leads')&&work===undefined)||((audit||security)&&activity===undefined)||(ownerInbox&&inbox===undefined));
 const failures=[work===null?'Lead work':'',activity===null?'Activity':'',inbox===null?'WhatsApp':''].filter(Boolean);
 const alerts=metrics.filter(m=>typeof m.value==='number'&&m.value>0&&m.id!=='call-management');
 const email=canRead(actor,'email-inbox');
 const notifications=security&&allowedPage(actor,'security/alerts');
 const showAttention=!!(alerts.length||work?.late||email||canRead(actor,'whatsapp-inbox')||access('whatsapp-assigned')||notifications);
 function shortcut(d:Department,i:number){return <div key={d.id} className="cc-favourite">
  <Link prefetch={false} href={destination(actor,d)}><Icon name={d.id} size={17}/>{d.title}</Link>
  <button disabled={!i} aria-label={'Move '+d.title+' earlier'} onClick={()=>move(i,-1)}>←</button>
  <button disabled={i===pins.length-1} aria-label={'Move '+d.title+' later'} onClick={()=>move(i,1)}>→</button>
  <button aria-label={'Unpin '+d.title} onClick={()=>update({pins:toggle(pins,d.id)})}>×</button>
 </div>}
 return <main className="cc01">
  <header className="cc-welcome"><div><span>Central Command Centre</span><h1>Welcome, {actor.display_name}</h1>
   <p>{actor.role_name} · {format.format(new Date())}</p></div>
   <div className="cc-total"><strong>{items.length}</strong><div>Available workspaces{allowedPage(actor,'account')&&<Link prefetch={false} href="/admin/account">My account <Icon name="arrow" size={14}/></Link>}</div></div>
  </header>
  {(actions.length>0||access('administration'))&&<nav className="cc-strip" aria-label="Quick actions"><b>Quick actions</b>
   {actions.map(([id,title])=><Link key={id} prefetch={false} href={moduleHref(id)}><Icon name={id==='leads-overview'?'leads':id} size={16}/>{title}</Link>)}
   {access('administration')&&<Link prefetch={false} href={departmentHref('administration')}><Icon name="security" size={16}/>Administration security</Link>}
  </nav>}
  <div className="cc-tools"><h2>Workspaces <small>{items.length}</small></h2>
   <div className="cc-switch" role="group" aria-label="Display mode">{views.map((v,i)=><button key={v} aria-pressed={view===v} onClick={()=>update({view:v})}><Icon name={['cc-board','command','cc-list'][i]} size={16}/>{v}</button>)}</div>
   {scope&&<button className="cc-sync" onClick={()=>refresh(n=>n+1)} disabled={!!waiting} aria-label="Refresh summary" title="Refresh summary"><Icon name="cc-refresh" size={18}/></button>}
  </div>
  {waiting&&<div role="status" className="cc-status">Updating operational summary…</div>}
  {!!failures.length&&<div role="status" className="cc-status">{failures.join(' · ')} unavailable. Other workspaces remain accessible.</div>}
  {view==='Dashboard'&&<>
   {!!metrics.length&&<section className="cc-metrics" aria-label="Operational summary">{metrics.map(m=><Link key={m.id} href={m.href} prefetch={false}>
    <span><Icon name={m.id} size={18}/>{m.title}</span><strong>{m.value}</strong><small>{m.note}</small></Link>)}</section>}
   <div className="cc-columns">
    {showAttention&&<section className="cc-box"><h3>Attention & inboxes</h3>
     {!!work?.late&&<Link prefetch={false} href={moduleHref('leads-followups')}><span>Overdue follow-ups</span><b>{work.late}</b></Link>}
     {alerts.map(m=><Link key={m.id} prefetch={false} href={m.href}><span>{m.title}</span><b>{m.value}</b></Link>)}
     {email&&<Link prefetch={false} href={moduleHref('email-inbox')}>Email inbox <small>Check unread in Mail →</small></Link>}
     {canRead(actor,'whatsapp-inbox')&&!inbox?.unread&&<Link prefetch={false} href={moduleHref('whatsapp-inbox')}>WhatsApp inbox <small>{inbox?.enabled===false?'Inbox disabled':'Open inbox →'}</small></Link>}
     {access('whatsapp-assigned')&&<Link prefetch={false} href={departmentHref('whatsapp-assigned')}>Assigned WhatsApp inbox <Icon name="arrow" size={16}/></Link>}
     {notifications&&<Link href="/admin/security/alerts" prefetch={false}>Security notifications <Icon name="arrow" size={16}/></Link>}
    </section>}
    {activity?.events&&<section className="cc-box"><h3>{audit?'Recent administration activity':'Your security activity'}</h3>
     {activity.events.map((e,i)=><Link prefetch={false} key={i} href={eventsHref}><span>{e.module} · {e.action.replaceAll('_',' ')}</span><time dateTime={e.created_at}>{new Date(e.created_at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</time></Link>)}
     {!activity.events.length&&<p>No matching events.</p>}<Link prefetch={false} href={eventsHref}>View history <Icon name="arrow" size={16}/></Link>
    </section>}
   </div>
  </>}
  {!!pins.length&&<div className="cc-strip"><b>Pinned</b>{ordered(pins).map(shortcut)}</div>}
  {!!recent.length&&<nav className="cc-strip" aria-label="Recently accessed"><b>Recent</b>{ordered(recent).map(d=><Link key={d.id} prefetch={false} href={destination(actor,d)}>{d.title}</Link>)}</nav>}
  <div className="cc-find"><label><Icon name="cc-search" size={18}/><input aria-label="Search workspaces" type="search" placeholder="Search workspaces or departments" value={query} onChange={e=>search(e.target.value)}/></label>
   <select aria-label="Filter workspaces" value={filter} onChange={e=>choose(e.target.value)}><option value="">All departments</option><option value="pins">Pinned</option><option value="recent">Recently accessed</option>{categories.map(c=><option key={c}>{c}</option>)}</select>
   <small aria-live="polite">{results.length} of {items.length}</small>
  </div>
  {!results.length&&<p>No matching workspaces. <button onClick={()=>{choose('');search('')}}>Clear filters</button></p>}
  {categories.map(category=>{
   const group=results.filter(d=>d.category===category);if(!group.length)return null;
   const expanded=!!term||!!filter||!closed.includes(category);
   return <section key={category} className="cc-group"><h3><button aria-expanded={expanded} disabled={!!term||!!filter} onClick={()=>update({closed:toggle(closed,category)})}><Icon name="arrow" size={16}/>{category}<small>{group.length}</small></button></h3>
    {expanded&&<div className={view==='List'?'cc-list':'cc-grid'}>{group.map(d=>{
     const metric=metrics.find(m=>m.id===d.id),pin=pins.includes(d.id);
     return <article key={d.id}><Link href={destination(actor,d)} prefetch={false}><i><Icon name={d.id} size={22}/></i><div><strong>{d.title}</strong><p>{d.description}</p></div>
      {metric&&<small>{metric.value} · {metric.title}</small>}</Link>
      <button aria-label={(pin?'Unpin ':'Pin ')+d.title} title={pin?'Unpin':'Pin workspace'} aria-pressed={pin} onClick={()=>update({pins:toggle(pins,d.id)})}><Icon name="cc-pin" size={17}/></button></article>;
    })}</div>}
   </section>;
  })}
  <MailControls actor={actor}/>
  <footer><strong>Coordination only.</strong> Use Leads for incoming requests. Test registers accept fictional data only. Do not enter clinical records, payment details or identity documents.</footer>
 </main>;
}
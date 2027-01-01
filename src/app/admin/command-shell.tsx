'use client';
import {OwnerProvider,OwnerEditButton,OwnerAvatar} from './owner-profile';
import SessionTimeoutMonitor from './session-timeout-monitor';
import {groupPage} from '../../lib/lead-groups';
import {Fragment} from 'react';
import Link from 'next/link';
import {useEffect,useRef,useState,type ReactNode,type FormEvent} from 'react';
import {useSearchParams,usePathname,useRouter} from 'next/navigation';
import {accountItems,securityItems,departments,departmentHref,workspaceItems as departmentItems,visibleDepartments, type CommandActor,type NavItem} from './command-navigation';
import './admin.css';
import './command-centre.css';
import './register-layout.css';
import {observeRegisterTables} from './register-tables';
import CommandIcon from './command-icons';
import SidebarGroup from './sidebar-group';
import {administrationItems} from './administration-navigation';
import {remember} from './command-preferences';
import {resolvePageHelp} from './command-help';
import {doctorPortalPages} from './command-navigation';
import {allowedPage} from '../../lib/admin/page-policy';
const accessible=(a:CommandActor,href:string)=>!/^\/admin\/(security(?:\/|$)|account$|email-verification$|mobile-verification$)/.test(href)||allowedPage(a,href.slice(7));

type Props={actor:CommandActor;workspace:string;page?:string;children:ReactNode;onLogout:()=>void|Promise<void>;onPassword?:()=>void};
const home:NavItem={id:'command',label:'Command Centre',href:'/admin',icon:'command',group:'Home'};
function useSpecialLinks(actor:CommandActor,workspace:string){
 const [allowed,setAllowed]=useState<string[]>([]);
 const source=workspace==='all'?[...securityItems,...accountItems]:workspace==='security'?securityItems:workspace==='account'?accountItems:[];
 useEffect(()=>{const ac=new AbortController();setAllowed([]);const items=source.filter(i=>(!i.ownerOnly||actor.is_owner)&&accessible(actor,i.href));void(async()=>{for(const item of items){if(ac.signal.aborted)return;if(!item.probe)continue;try{const r=await fetch(item.probe,{credentials:'same-origin',cache:'no-store',signal:ac.signal});if(r.ok&&!ac.signal.aborted)setAllowed(a=>[...a,item.id]);void r.body?.cancel().catch(()=>{});}catch{/* unavailable until server confirms */}}})();return()=>ac.abort();},[workspace,actor.id,actor.is_owner,actor.permissions.join(",")]);
 return source.filter(i=>(!i.securityCheck||actor.securityPages?.includes(i.href.slice(7)))&&accessible(actor,i.href)&&(!i.ownerOnly||actor.is_owner)&&(!i.probe||allowed.includes(i.id)));
}
export default function CommandShell(props:Props){
 return props.workspace==='hospitals'?<HospitalShell {...props}/>:<Shell {...props}/>;
}
function HospitalShell(props:Props){
 const params=useSearchParams();
 return <Shell {...props} hospitalReports={props.page==='hospitals'&&params?.get('view')==='reports'&&!params.has('hospital')}/>;
}
function Shell({actor,workspace,page='',children,onLogout,onPassword,hospitalReports=false}:Props&{hospitalReports?:boolean}){
 const pathname=usePathname();
 useEffect(()=>{
  if(page!=='__unavailable__'&&workspace!=='command')remember(actor,pathname?.startsWith('/admin/security')?'security':workspace);
 },[actor,workspace,page,pathname]);
 const [expanded,expand]=useState(true);useEffect(()=>{if(groupPage(page)||page==='leads-all')expand(true)},[page]);
 const showSidebar=workspace!=='command';
 const router=useRouter(),mainRef=useRef<HTMLDivElement>(null);const [collapsed,setCollapsed]=useState(false),[mobile,setMobile]=useState(false),[narrow,setNarrow]=useState(false),[query,setQuery]=useState(''),[searchOpen,setSearchOpen]=useState(false),[profileOpen,setProfileOpen]=useState(false),[helpOpen,setHelpOpen]=useState(false);const navRef=useRef<HTMLButtonElement>(null),searchRef=useRef<HTMLDivElement>(null),profileRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{const restore=(e:PageTransitionEvent)=>{if(e.persisted)window.dispatchEvent(new CustomEvent('ems:changed',{detail:'access'}))};window.addEventListener('pageshow',restore);return()=>window.removeEventListener('pageshow',restore)},[]);
 useEffect(()=>{const m=window.matchMedia('(max-width: 820px)');const sync=()=>{setNarrow(m.matches);setMobile(false)};sync();m.addEventListener('change',sync);return()=>m.removeEventListener('change',sync)},[]);
 useEffect(()=>{function outside(e:PointerEvent){if(e.target instanceof Node){if(!searchRef.current?.contains(e.target))setSearchOpen(false);if(!profileRef.current?.contains(e.target))setProfileOpen(false)}}function esc(e:KeyboardEvent){if(e.key==='Escape'){setSearchOpen(false);setProfileOpen(false);setHelpOpen(false);if(mobile){setMobile(false);navRef.current?.focus()}}}document.addEventListener('pointerdown',outside);document.addEventListener('keydown',esc);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',esc)}},[mobile]);
 const visible=visibleDepartments(actor),special=useSpecialLinks(actor,workspace==='administration'?'security':workspace),extraSearch=useSpecialLinks(actor,searchOpen&&query.trim().length>1?(workspace==='administration'?'account':'all'):'none'),department=departments.find(d=>d.id===workspace);

   const navItems:NavItem[]=workspace==='administration'?administrationItems(actor):workspace==='command'?[home,...visible.map(d=>({id:d.id,label:d.title,href:departmentHref(d.id),icon:d.icon,group:d.category}))]:workspace==='security'||workspace==='account'?[home,...special]:[home,...(department&&workspace==='whatsapp-assigned'?departmentItems(actor,workspace):department?[...(workspace==='leads'?[]:[{id:'overview',label:workspace==='hospitals'?'Hospital Management Overview':department.title+' overview',href:departmentHref(workspace),icon:'◈',group:workspace==='hospitals'?'Overview':'Home'}]),...departmentItems(actor,workspace)]:[])];
 const active=(i:NavItem)=>i.id==='command'?workspace==='command':workspace==='command'?false:workspace==='security'||workspace==='account'?pathname===i.href:workspace==='administration'&&i.id==='org'?(page==='org'||!!page?.startsWith('org-')):i.id===(hospitalReports?'hospital-reports':page||'overview');
 const pageHelp=resolvePageHelp(workspace,page,pathname ?? '');
 const verified=[...special,...extraSearch];const available=(i:NavItem)=>!i.probe||verified.some(v=>v.href===i.href);
 const doctorGroups=[['Acquisition & Onboarding','Doctor Outreach','Doctor Register'],['Professional Verification','Qualifications & Registrations','Specialties & Clinical Expertise'],['Hospital Affiliations','Hospital Affiliations','Consultation & Availability'],['Partnerships & Commercial','Partnership Management','Commercial Information'],['Agreements & Documents','Agreement Management','Confidential Documents'],['Portal & Communications',...Object.values(doctorPortalPages)],['Publication & Intelligence','Public Profiles','Reports & Analytics']];
 const doctorPages:Record<string,string>={'Doctor Register':'doctors','Qualifications & Registrations':'doctor-credentials','Specialties & Clinical Expertise':'doctor-expertise','Hospital Affiliations':'doctor-affiliations','Consultation & Availability':'doctor-schedules'};
 const grouped:NavItem[]=workspace==='doctors'?[
  {...navItems.find(i=>i.id==='overview')!,label:'Doctor Management Overview',group:'Overview'},
  ...doctorGroups.flatMap(([heading,...labels],n)=>labels.flatMap<NavItem>((label,j)=>{
   const id=doctorPages[label]??Object.keys(doctorPortalPages).find(key=>doctorPortalPages[key]===label),item=navItems.find(i=>i.id===id);
   if(id&&!item)return [];
   return [{...(item??{id:`doctor-next-${n}-${j}`,planned:true,detail:'Subsequent phase',href:'',icon:'◇'}),label,group:`0${n+1} — ${heading}`}];
  }))
 ]:navItems.filter(i=>i.id!=='command'&&accessible(actor,i.href));
 const searchable=[home,...administrationItems(actor).filter(i=>!i.planned&&available(i)),...visible.flatMap(d=>[{id:d.id,label:d.id==='hospitals'?'Hospital Management Overview':d.title,href:departmentHref(d.id),icon:d.icon,group:d.category},...departmentItems(actor,d.id)]),{id:'account',label:'My Account',href:'/admin/account',icon:'AD',group:'Account'},...verified];
 const searchResults=searchable.filter((i,n,a)=>accessible(actor,i.href)&&a.findIndex(x=>x.href===i.href)===n)
  .map(i=>Object.hasOwn(doctorPortalPages,i.id)?{...i,group:'Doctor Management · '+i.group}:i)
  .filter(i=>!query.trim()||(`${i.label} ${i.group}`).toLowerCase().includes(query.trim().toLowerCase())).slice(0,10);
 const searchScroll=useRef(new Map<string,number>());
 useEffect(()=>{setMobile(false);setSearchOpen(false);setProfileOpen(false);setHelpOpen(false);
  const main=mainRef.current;if(!main)return;
  if(workspace!=='search'){main.scrollTop=0;return}
  const key=page||'home';main.scrollTop=searchScroll.current.get(key)??0;
  const save=()=>searchScroll.current.set(key,main.scrollTop);
  main.addEventListener('scroll',save);return()=>main.removeEventListener('scroll',save);
 },[pathname,workspace,page]);
 useEffect(()=>{
  const main=mainRef.current;
  if(main)return observeRegisterTables(main);
 },[]);
 function searchSubmit(e:FormEvent){e.preventDefault();if(query.trim()&&searchResults[0]){setSearchOpen(false);router.push(searchResults[0].href);}}
 return <OwnerProvider id={actor.id} card={actor.is_owner&&!actor.must_change_password&&!actor.qa_account?actor.ownerCard:undefined}><div className={'wa-shell wc-shell'+(!showSidebar?' wc-command-home':'')+(showSidebar&&collapsed?' wc-collapsed':'')}>{actor.managedSession&&<SessionTimeoutMonitor/>}
  <header className="wc-header"><div className="wc-header-brand">{showSidebar&&<button ref={navRef} type="button" className="wc-icon-button" aria-label={(narrow?mobile:!collapsed)?'Collapse navigation':'Expand navigation'} aria-expanded={narrow?mobile:!collapsed} aria-controls="wc-sidebar" onClick={()=>narrow?setMobile(v=>!v):setCollapsed(v=>!v)}><CommandIcon name="menu"/></button>}<Link className="wc-brand" href="/admin" aria-label="Welmity Command Centre" prefetch={false}><img src="/brand/Welmity_Logo_Admin_HiRes.png" alt="WELMITY" width={1598} height={424}/></Link></div>
  <div className="wc-search" ref={searchRef}><form onSubmit={searchSubmit}><CommandIcon name="search" size={18}/><input aria-label="Search authorized pages" placeholder="Search modules and pages…" value={query} onFocus={()=>setSearchOpen(true)} onChange={e=>{setQuery(e.target.value);setSearchOpen(true)}}/></form>{searchOpen&&<div className="wc-popover wc-search-results"><small>AUTHORIZED NAVIGATION</small>{searchResults.map(i=><Link key={i.href} href={i.href} prefetch={false}><span className="wc-icon-label"><CommandIcon name={i.id} size={17}/>{i.label}</span><small>{i.group}</small></Link>)}{!searchResults.length&&<p>No matching pages.</p>}</div>}</div>
  <div className="wc-header-tools"><button className="wc-icon-button wc-help" type="button" aria-label={"Help for "+pageHelp.title} aria-expanded={helpOpen} aria-controls="wc-context-help" onClick={()=>setHelpOpen(v=>!v)}><CommandIcon name="help"/></button><button type="button" className="wc-icon-button wc-notifications" disabled title="Notification inbox is planned" aria-label="Notification inbox not yet enabled"><CommandIcon name="alerts"/></button><div className="wc-profile-wrap" ref={profileRef}><button className="wc-profile" type="button" aria-expanded={profileOpen} onClick={()=>setProfileOpen(v=>!v)}><span className="wc-avatar"><OwnerAvatar name={actor.display_name}/></span><span className="wc-profile-text"><strong>{actor.display_name}</strong><small>{actor.ownerCard?.designation||actor.role_name}</small></span><CommandIcon name="chevron" size={14}/></button>{profileOpen&&<div className="wc-popover wc-profile-menu"><OwnerEditButton menu dismiss={()=>setProfileOpen(false)}/><Link href="/admin/account" prefetch={false}><span className="wc-icon-label"><CommandIcon name="account" size={17}/>My account</span></Link><Link href="/admin/security" prefetch={false}><span className="wc-icon-label"><CommandIcon name="security" size={17}/>Personal security</span></Link><a href="/"><span className="wc-icon-label"><CommandIcon name="external" size={17}/>Public website</span></a>{onPassword?<button type="button" onClick={()=>{setProfileOpen(false);onPassword()}}><span className="wc-icon-label"><CommandIcon name="password" size={17}/>Change password</span></button>:<Link href="/admin?password=1" prefetch={false}><span className="wc-icon-label"><CommandIcon name="password" size={17}/>Change password</span></Link>}<button type="button" onClick={()=>void onLogout()}><span className="wc-icon-label"><CommandIcon name="logout" size={17}/>Sign out</span></button></div>}</div></div>
  {helpOpen&&<div id="wc-context-help" className="wc-help-panel wc-context-help" role="region" aria-label={"Help for "+pageHelp.title}><span className="wc-help-kicker"><CommandIcon name="help" size={15}/> PAGE HELP</span><h2>{pageHelp.title}</h2><p>{pageHelp.purpose}</p><h3>How to use this page</h3><ol>{pageHelp.actions.map(action=><li key={action}>{action}</li>)}</ol>{pageHelp.note&&<p className="wc-help-note">{pageHelp.note}</p>}<p className="wc-help-sync">Data updates automatically when it is safe to do so; editing is protected. Available actions depend on your permissions.</p><button type="button" onClick={()=>setHelpOpen(false)}>Close</button></div>}
  </header>
  {showSidebar&&narrow&&mobile&&<button className="wc-backdrop" type="button" aria-label="Close navigation" onClick={()=>{setMobile(false);navRef.current?.focus()}}/>}
  {showSidebar&&<aside data-workspace={workspace} id="wc-sidebar" className={'wc-sidebar'+(mobile?' wc-mobile-open':'')}><Link className="wc-pinned-home" href="/admin" prefetch={false} title="Command Centre" aria-label="Command Centre"><i><CommandIcon name="command" size={18}/></i><span>Command Centre</span></Link><nav aria-label="Workspace navigation">{[...new Set(grouped.map(i=>i.group))].map(g=><SidebarGroup key={[actor.id,workspace,g].join(':')} user={actor.id} workspace={workspace} name={g} rail={collapsed&&!narrow} active={grouped.find(i=>i.group===g&&active(i))?.id??''}>{grouped.filter(i=>i.group===g&&(expanded||!groupPage(i.id))).map(item=>{
    const i=item.probe&&!available(item)?{...item,planned:true,detail:'Unavailable for this session'}:item;
    const title=[i.label,i.detail].filter(Boolean).join(' · ');
    const content=<><i aria-hidden="true"><CommandIcon name={workspace==='administration'?i.icon:i.id} size={18}/></i><span>{i.label}{i.detail&&<small className="adm-nav-detail">{i.detail}</small>}</span></>;
    return <Fragment key={i.id}>{i.planned?<span className="adm-nav-planned" aria-disabled="true" title={title} aria-label={title}>{content}</span>:<Link style={groupPage(i.id)&&!collapsed?{paddingLeft:34}:undefined} title={title} aria-label={title} aria-current={active(i)?'page':undefined} className={active(i)?'wc-nav-current':''} href={i.href} prefetch={false} onClick={()=>setMobile(false)}>{content}</Link>}{i.id==='leads-all'&&!collapsed&&<button className="lead-expand" aria-label="Toggle lead categories" aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded?'−':'+'}</button>}</Fragment>;
  })}</SidebarGroup>)}</nav><div className="wc-sidebar-footer"><Link href="/admin/account" title="My account" prefetch={false}><i aria-hidden="true"><CommandIcon name="account" size={18}/></i><span>My account</span></Link><a href="/" title="Public website"><i aria-hidden="true"><CommandIcon name="external" size={17}/></i><span>Public website</span></a></div></aside>}
  <div className="wc-main" ref={mainRef}>{children}</div>
 </div></OwnerProvider>;
}

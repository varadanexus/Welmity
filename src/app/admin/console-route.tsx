'use client';
import {Suspense,type ReactNode} from 'react';
import {departments} from './command-navigation';
import {useEffect} from 'react';
import {usePathname,useSearchParams,useRouter} from 'next/navigation';
import AdminConsole from './workspace';
import {consoleWorkspace} from './console-route-path';
import './admin.css';
function ConsoleRoute({workspace}:{workspace:string}){const q=useSearchParams();const pages=q.getAll('page'),router=useRouter();
 const requested=pages.length===1?pages[0]:pages.length?'__invalid__':'';
 const legacy=workspace==='amity-ai'&&['amity-leads','amity-live-enquiries'].includes(requested);
 useEffect(()=>{if(legacy)router.replace('/admin/workspaces/leads?page=leads-all')},[legacy,router]);
 if(legacy)return <EntryLoading/>;
 const page=workspace==='leads'&&!departments.find(d=>d.id==='leads')?.pages.includes(requested)?'leads-overview':requested;
 return <AdminConsole workspaceId={workspace} initialPage={workspace==='command'?'':page} passwordRequested={workspace==='command'&&q.get('password')==='1'}/>;}
function EntryLoading(){return <div className="wa-splash" role="status">Opening administration…</div>}
export default function AdminRouteHost({children}:{children:ReactNode}){const path=usePathname();const workspace=consoleWorkspace(path);return workspace===null?<>{children}</>:<><Suspense fallback={<EntryLoading/>}><ConsoleRoute workspace={workspace}/></Suspense>{children}</>;}

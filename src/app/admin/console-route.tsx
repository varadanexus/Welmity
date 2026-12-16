'use client';
import {Suspense,type ReactNode} from 'react';
import {usePathname,useSearchParams} from 'next/navigation';
import AdminConsole from './workspace';
import {consoleWorkspace} from './console-route-path';
import './admin.css';
function ConsoleRoute({workspace}:{workspace:string}){const q=useSearchParams();const pages=q.getAll('page');return <AdminConsole workspaceId={workspace} initialPage={workspace==='command'?'':pages.length===1?pages[0]:pages.length>1?'__invalid__':''} passwordRequested={workspace==='command'&&q.get('password')==='1'}/>;}
function EntryLoading(){return <div className="wa-splash" role="status">Opening administration…</div>}
export default function AdminRouteHost({children}:{children:ReactNode}){const path=usePathname();const workspace=consoleWorkspace(path);return workspace===null?<>{children}</>:<><Suspense fallback={<EntryLoading/>}><ConsoleRoute workspace={workspace}/></Suspense>{children}</>;}

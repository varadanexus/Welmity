'use client';
import {Suspense,type ReactNode} from 'react';
import {usePathname,useSearchParams} from 'next/navigation';
import AdminConsole from './workspace';
import {consoleWorkspace} from './console-route-path';
import './admin.css';
function ConsoleRoute(){const query=useSearchParams();return <AdminConsole workspaceId="command" passwordRequested={query?.get('password')==='1'}/>;}
function EntryLoading(){return <div className="wa-splash" role="status">Opening administration…</div>}
export default function AdminRouteHost({children}:{children:ReactNode}){const path=usePathname();return consoleWorkspace(path)!=='command'?<>{children}</>:<><Suspense fallback={<EntryLoading/>}><ConsoleRoute/></Suspense>{children}</>;}

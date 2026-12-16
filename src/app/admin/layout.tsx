import {Suspense,type ReactNode} from 'react';
import SessionTimeoutMonitor from './session-timeout-monitor';
import AdminRouteHost from './console-route';
export default function AdminLayout({children}:{children:ReactNode}){return <><Suspense fallback={<div role="status">Opening administration…</div>}><AdminRouteHost>{children}</AdminRouteHost></Suspense><SessionTimeoutMonitor/></>;}

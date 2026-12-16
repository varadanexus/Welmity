import type {ReactNode} from 'react';
import SessionTimeoutMonitor from './session-timeout-monitor';
export default function AdminLayout({children}:{children:ReactNode}){return <>{children}<SessionTimeoutMonitor/></>;}

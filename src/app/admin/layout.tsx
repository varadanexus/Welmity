import {Suspense,type ReactNode} from 'react';
import SessionTimeoutMonitor from './session-timeout-monitor';
import AdminRouteHost from './console-route';
export default function AdminLayout({children}:{children:ReactNode}){
 const g11=process.env.NODE_ENV==='development'&&process.env.WELMITY_G11_LOCAL==='true';
 if(g11&&process.env.WELMITY_ADMIN_ORIGIN!=='http://localhost:3001')throw Error('Unexpected G11 admin origin');
 return <>
  {g11&&<aside aria-label="Environment" style={{position:'sticky',top:0,zIndex:10000,background:'#ffdf80',color:'#291b00',fontWeight:700,textAlign:'center',padding:'6px 12px'}}>WELMITY G11 · Local QA · Not production · Synthetic data only</aside>}
  <Suspense fallback={<div role="status">Opening administration…</div>}><AdminRouteHost>{children}</AdminRouteHost></Suspense>
  <SessionTimeoutMonitor/>
 </>;
}

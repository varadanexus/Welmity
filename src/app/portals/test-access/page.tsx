import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import TestPortal from './test-portal';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Local test portal | Welmity',robots:{index:false,follow:false}};
export default function Page(){if(process.env.NODE_ENV!=='development'||process.env.WELMITY_ADMIN_ORIGIN!=='http://localhost:3000')notFound();return <TestPortal/>}

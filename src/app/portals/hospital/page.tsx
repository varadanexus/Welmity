import type { Metadata } from 'next';
import AccessLanguage from '@/components/access-language';
import Connect from './connect';
import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {cookie} from '@/lib/server/external-session';
import {gateway} from '@/lib/external-portals';
import './connect.css';
export const metadata:Metadata={title:'WELMITY Partner Connect',robots:{index:false,follow:false}};
export default async function Page(){
 // Browsers carry the legacy #register fragment across this redirect.
 if(!(await cookies()).has(cookie))redirect(gateway('hospital'));
 return <Connect language={<AccessLanguage path="/portals/hospital"/>}/>;
}

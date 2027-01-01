import type {Metadata} from 'next';
import Connect from './connect';

export const metadata:Metadata={title:'WELMITY Doctor Connect',robots:{index:false,follow:false},referrer:'no-referrer'};
export default function Page(){return <Connect/>}
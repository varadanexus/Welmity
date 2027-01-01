import type {Metadata,Viewport} from 'next';
import Connect from './connect';

export const metadata:Metadata={title:'WELMITY Doctor Connect',robots:{index:false,follow:false},referrer:'no-referrer'};
export const viewport:Viewport={width:'device-width',initialScale:1,viewportFit:'cover',themeColor:'#0a2944'};
export default function Page(){return <Connect/>}
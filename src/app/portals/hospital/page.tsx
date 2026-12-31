import type { Metadata } from 'next';
import Connect from './connect';
import './connect.css';
export const metadata:Metadata={title:'WELMITY Partner Connect',robots:{index:false,follow:false}};
export default function Page(){return <Connect/>}

import type {Metadata} from 'next';
import {portals} from '@/lib/external-portals';
import Gateway from './gateway';
import './gateway.css';

export const metadata:Metadata={title:'Login | WELMITY',robots:{index:false,follow:false},referrer:'no-referrer',alternates:{canonical:'/login'}};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const query=await searchParams;
 const intent=portals.find(p=>p.id===query.portal);
 return <main className="wl-login">
  <header><a href="/" aria-label="WELMITY home"><img src="/brand/welmity-388.webp" width="194" height="34" alt="WELMITY"/></a><a href="/contact">Need help?</a></header>
  <section className="wl-access">
   <aside><small>WELMITY &nbsp; / &nbsp; PORTAL ACCESS</small><h1>Welcome to <br/>WELMITY.</h1><p>Sign in to your workspace or pick up where you left off with your hospital application.</p><div>For your security, never share a verification code or access key.</div></aside>
   <div className="wl-form"><Gateway unavailable={intent&&!intent.enabled?intent.title:''} register={query.register==='hospital'?'hospital':query.register?'choose':''}/></div>
  </section>
  <footer><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/contact">Support</a></footer>
 </main>;
}
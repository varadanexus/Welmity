import type {Metadata} from 'next';
import SiteShell from '@/components/site-chrome';
import AccessLanguage from '@/components/access-language';
import {portals} from '@/lib/external-portals';
import Gateway from './gateway';
import './gateway.css';

export const metadata:Metadata={title:'Login | WELMITY',robots:{index:false,follow:false},referrer:'no-referrer',alternates:{canonical:'/login'}};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const query=await searchParams;
 const intent=portals.find(p=>p.id===query.portal);
 return <SiteShell><AccessLanguage path="/login"/><div className="wl-login" lang="en" dir="ltr">
  <section className="wl-access">
   <aside><small>WELMITY &nbsp; / &nbsp; PORTAL ACCESS</small><h1>Welcome to <br/>WELMITY.</h1><p>Sign in to your workspace, start an application or check its status.</p><div>For your security, never share a verification code or access key.</div></aside>
   <div className="wl-form"><Gateway unavailable={intent&&!intent.enabled?intent.title:''} register={query.register==='hospital'?'hospital':query.register?'choose':''}/></div>
  </section>
 </div></SiteShell>;
}
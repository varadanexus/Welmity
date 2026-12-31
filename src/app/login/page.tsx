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
  <section className="wl-access" aria-labelledby="access-heading">
   <Gateway unavailable={intent&&!intent.enabled?intent.title:''} register={query.register==='hospital'?'applicant':query.register?'choose':query.security==='mobile'?'mobile':query.security==='password'?'change':''}/>
  </section>
 </div></SiteShell>;
}
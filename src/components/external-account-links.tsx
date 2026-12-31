'use client';
import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {usePathname} from 'next/navigation';
import {localeOf,type Locale} from '../lib/locales';
import './external-account-links.css';

const labels:Record<Locale,[string,string]>={en:['Login','My Account'],ar:['تسجيل الدخول','حسابي'],fr:['Connexion','Mon compte'],bn:['লগইন','আমার অ্যাকাউন্ট'],ru:['Войти','Мой профиль'],es:['Iniciar sesión','Mi cuenta'],pt:['Entrar','Minha conta'],sw:['Ingia','Akaunti yangu'],hi:['लॉग इन','मेरा खाता'],ur:['لاگ ان','میرا اکاؤنٹ']};
// Mount only on the public shell. Account UI is independent of editorial source revisions.
export default function AccountLinks({signedIn}:{signedIn?:boolean}){
 const path=usePathname();
 const managed=signedIn!==undefined;
 const [targets,set]=useState<Element[]>([]),[active,mark]=useState(false),[lang,language]=useState<Locale>('en');
 useEffect(()=>{
  if(!managed&&/^\/(admin|api|login|portals)(\/|$)/.test(path??'')){set([]);return}
  const ac=new AbortController();let checked=false;
  function refresh(){
   fetch('/api/external-session',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"op":"status"}',cache:'no-store',signal:ac.signal}).then(r=>r.json()).then(v=>{if(!ac.signal.aborted)mark(v.active===true)}).catch(()=>{});
  }
  function mount(){
   const shell=document.querySelector('.signature[lang]');
   const nodes=shell?Array.from(shell.querySelectorAll('.utility .ribbon .wrap, #mobile-nav nav')):[];
   set(old=>old.length===nodes.length&&old.every((n,i)=>n===nodes[i])?old:nodes);
   if(!nodes.length)return;
   language(localeOf(shell?.getAttribute('lang')||''));
   if(!managed&&!checked){checked=true;refresh()}
  }
  mount();const observer=new MutationObserver(mount);
  observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['lang']});
  window.addEventListener('pageshow',e=>{if(e.persisted&&checked)refresh()},{signal:ac.signal});
  return()=>{observer.disconnect();ac.abort()};
 },[path,managed]);
 return targets.map((target,i)=>createPortal(<a className="external-entry" href="/login" hrefLang="en" rel="nofollow">{labels[lang][(signedIn??active)?1:0]}</a>,target,String(i)));
}
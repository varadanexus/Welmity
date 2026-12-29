'use client';
import {createContext,useContext,type ComponentProps} from 'react';
import Link from 'next/link';
import type {Words} from '../lib/translation';
import {copyKey} from '../lib/edition-key';
export type EditionShell={lang:string;root:string;words:Words;links:Words;routes:Words;hidden:string[];preview?:boolean};
export const EditionContext=createContext<EditionShell|null>(null);
export function useEdition(){return useContext(EditionContext)}
export function useCopy(){
 const edition=useEdition();
 return (value:string)=>{
  if(!edition||!value)return value;
  const translated=edition.words[copyKey(value)]?.trim();
  if(translated)return translated;
  return edition.preview?'⚠ '+value:'[EN] '+value;
 };
}
export function editionHref(e:EditionShell|null,href:string){
 if(!e||!href.startsWith('/'))return href;
 const [path,hash]=href.split('#');
 if(path==='/plan'&&e.routes['/'])return e.routes['/']+'#planner';
 return (e.routes[path]??path)+(hash?'#'+hash:'');
}
export function ContentLink({href,children,prefetch,plain,onNavigate,...props}:Omit<ComponentProps<'a'>,'href'>&{href:string;plain?:boolean;prefetch?:boolean;onNavigate?:ComponentProps<typeof Link>['onNavigate']}){
 const e=useEdition();
 if(!e)return plain?<a {...props} href={href}>{children}</a>:<Link {...props} prefetch={prefetch} onNavigate={onNavigate} href={href}>{children}</Link>;
 const path=href.split('#')[0];
 if(e.hidden.includes(path))return null;
 const english=href.startsWith('/')&&!e.routes[path]&&!(path==='/plan'&&e.routes['/']);
 return <a {...props} href={e.preview&&!href.startsWith('#')?undefined:editionHref(e,href)} hrefLang={english?'en':undefined}>{children}{english&&<bdi lang="en"> (EN)</bdi>}</a>;
}
'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {findKnowledge,type Catalog,type DirectoryTopic,type SearchScope} from '../lib/amity-knowledge';
import styles from './welmity-concierge.module.css';
export function useLiveKnowledge(enabled:boolean,pathname:string,revision:number){
 const key=pathname+':'+revision;
 const [state,setState]=useState<{key:string;catalog:Catalog|null;status:'loading'|'ready'|'unavailable'}>({key:'',catalog:null,status:'loading'});
 useEffect(()=>{
  if(!enabled)return;
  let active=true;let controller:AbortController|undefined;
  async function refresh(){controller?.abort();const request=new AbortController();controller=request;setState({key,catalog:null,status:'loading'});
   try{const r=await fetch('/api/amity-public-knowledge',{cache:'no-store',signal:request.signal});if(!r.ok)throw Error('unavailable');const data=await r.json() as Catalog;if(active&&!request.signal.aborted)setState({key,catalog:data,status:'ready'});}catch{if(active&&!request.signal.aborted)setState({key,catalog:null,status:'unavailable'});}
  }
  void refresh(); const onFocus=()=>{if(document.visibilityState==='visible')void refresh();}; window.addEventListener('focus',onFocus);
  return()=>{active=false;controller?.abort();window.removeEventListener('focus',onFocus);};
 },[enabled,key]);
 return enabled&&state.key===key?state:{catalog:null,status:'loading' as const};
}
export function LiveKnowledge({catalog,status,topic,question,scope,heading}:{catalog:Catalog|null;status:'loading'|'ready'|'unavailable';topic:DirectoryTopic;question:string;scope?:SearchScope;heading?:string}){
 if(status==='loading')return <p className={styles.knowledgeNote}>Checking current directory…</p>;
 if(!catalog&&topic!=='treatments')return null;
 if(!catalog)return <p className={styles.knowledgeNote}>The live directory is temporarily unavailable. Please try again or open the directory.</p>;
 const result=findKnowledge(catalog,topic,question,scope);
 if(topic!=='treatments'&&(!result.available||!result.rows.length))return null;
 if(!result.available)return <p className={styles.knowledgeNote}>The live directory is temporarily unavailable. Please check again later.</p>;
 if(!result.rows.length)return <p className={styles.knowledgeNote}>No matching care guides at the moment.</p>;
 return <div className={styles.knowledgeCards}>{heading&&<strong style={{display:'block',marginTop:10}}>{heading}</strong>}{scope&&(scope.specialty||scope.city)&&<small>Search: {[scope.specialty,topic!=='treatments'?scope.city:undefined].filter(Boolean).join(' · ')}</small>}<small>{result.preview?(result.filtered?'Matching editorial preview guides':'Editorial preview guides — general examples'):result.filtered?'Current published matches for recognized filters':'Current published examples — not personalized matches'}</small>{result.rows.map(r=><Link key={r.href} href={r.href}><strong>{r.name}</strong>{r.detail&&<span>{r.detail}</span>}<span>{topic==='treatments'?'View care guide →':'View profile →'}</span></Link>)}<small>Listings are not clinical recommendations or confirmation of availability. Results reflect the latest catalog check.</small></div>;
}

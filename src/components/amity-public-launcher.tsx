'use client';
import {useEffect,useState} from 'react';
import dynamic from 'next/dynamic';
const WelmityConcierge=dynamic(()=>import('./welmity-concierge'));
import {clearChatStorage,publicChatMemory} from '../lib/amity-chat-session';
export default function AmityPublicLauncher(){
 const [enabled,setEnabled]=useState(false),[messaging,setMessaging]=useState(false);
 useEffect(()=>{let disposed=false;let active:AbortController|null=null;let timer:ReturnType<typeof setTimeout>|undefined;
  async function check(){if(disposed||document.hidden||active)return;const ac=new AbortController();active=ac;const timeout=setTimeout(()=>ac.abort(),6000);
   try{
    const r=await fetch('/api/amity-public-status',{cache:'no-store',credentials:'omit',signal:ac.signal});
    const v=r.ok?await r.json():null;
    if(!disposed&&!ac.signal.aborted&&!document.hidden){
     if(v?.messaging===false)clearChatStorage(publicChatMemory);
     setMessaging(v?.enabled===true&&v?.messaging===true);
     setEnabled(v?.enabled===true&&typeof v.messaging==='boolean');
    }
   }catch{if(!disposed)setEnabled(false);}finally{clearTimeout(timeout);active=null;if(!disposed){clearTimeout(timer);timer=setTimeout(check,30000);}}
  }
  function visibility(){clearTimeout(timer);if(document.hidden){setEnabled(false);active?.abort();}else if(!active)void check();}
  timer=setTimeout(check,0);document.addEventListener('visibilitychange',visibility);return()=>{disposed=true;clearTimeout(timer);active?.abort();document.removeEventListener('visibilitychange',visibility);};
 },[]);
 return enabled?<WelmityConcierge key={messaging?'live':'navigation'} publicLive={messaging}/>:null;
}

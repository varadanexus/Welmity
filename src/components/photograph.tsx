'use client';
import {useState} from 'react';
import {getImageProps} from 'next/image';
import {photography,type Slot} from '../lib/photography';

export default function Photograph({id}:{id?:Slot}){
 const [failed,setFailed]=useState('');
 const scene=id&&photography.get(id);
 const hero=id==='HERO-01';
 const heroSizes='(max-width: 999px) 100vw, 51vw';
 const released=scene && scene.approved && scene.published && Boolean(scene.rights.trim());
 if(!scene||(!released&&!scene.preview)||failed===id){
   if(!hero)return null;
   const {props}=getImageProps({src:'/images/website/home-about.png',width:1600,height:800,alt:'',sizes:heroSizes,loading:'eager',fetchPriority:'high'});
   return <figure className="scene concept"><img {...props}/></figure>;
 }
 const {props:desktop}=getImageProps({src:scene.desktop,width:scene.width,height:scene.height,alt:scene.alt||'',sizes:hero?heroSizes:'(max-width:760px) 90vw, 44vw',loading:hero?'eager':'lazy',fetchPriority:hero?'high':'auto'});
 const {props:mobile}=getImageProps({src:scene.mobile,width:scene.mobileWidth,height:scene.mobileHeight,alt:scene.alt,sizes:'100vw'});
 return <figure className="scene" data-concept={scene.classification==='synthetic'||(scene.preview&&!released)||undefined}><picture><source media="(max-width:760px)" srcSet={mobile.srcSet} sizes={mobile.sizes} width={scene.mobileWidth} height={scene.mobileHeight}/><img {...desktop} style={{objectPosition:scene.focus}} onError={()=>setFailed(scene.id)}/></picture></figure>;
}

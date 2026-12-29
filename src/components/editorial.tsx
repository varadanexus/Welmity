'use client';
import {useStoryAlt} from './story-alt';
import {useCopy,ContentLink} from './edition-context';
import Image from 'next/image';
import {Icon} from './public-home';
import type {ComponentProps} from 'react';
type SymbolName=ComponentProps<typeof Icon>['name'];
export function Plate({icon,src,alt=''}:{icon:SymbolName;src?:string;alt?:string}){
 if(src)return <Image className="plate" width={1680} height={1200} src={src} alt={alt} sizes="(max-width:800px) 90vw, 44vw"/>;
 return <svg className="plate" viewBox="0 0 560 400" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
 <rect width="560" height="400" fill="#103948"/>
 {Array.from({length:28},(_,i)=><ellipse key={i} cx="318" cy="194" rx="252" ry="126" transform={`rotate(${i*4} 318 194)`} stroke={i%4?'#91c7be':'#edd198'} opacity={i%4?.36:.72} fill="none" strokeWidth=".75"/>)}
 <circle cx="318" cy="194" r="88" fill="#0a2439" stroke="#c4a46e"/><g transform="translate(280 156)" color="#edd198"><Icon name={icon} size={76}/></g></svg>;
}
export function Edition({title,accent,description,label,action,icon,photo}:{photo?:string;title:string;accent:string;description:string;label:string;action?:string;icon:SymbolName}){
 return <section className={photo?"edition cinematic":"edition"}><div className="wrap duo"><div><p className="eyebrow">{label}</p><h1>{title}<br/><em>{accent}</em></h1><p>{description}</p>{action&&<ContentLink plain className="btn btn-primary" href="#request">{action} →</ContentLink>}</div>{photo?<Photo name={photo}/>:<Plate icon={icon}/>}</div></section>;
}
export function Features({rows}:{rows:[SymbolName,string,string?][]}){
 const tr=useCopy();
return <div className="features">{rows.map(([icon,title,body],i)=><div key={title} className="feature"><Icon name={icon} size={30}/><div><b><small>0{i+1}</small>{tr(title)}</b>{body&&tr(body)}</div></div>)}</div>}
export function Approach(){
 const tr=useCopy();
return <section className="perspective" id="perspective"><div className="wrap section split"><div><p className="eyebrow">{tr("The WELMITY Approach")}</p><h2>{tr("Founded by a doctor.")}<br/><em>{tr("Focused on you.")}</em></h2><p>{tr("Personalised guidance for international patients and their families, from the first enquiry to the journey home.")}</p><ContentLink plain className="editorial-link" href="/our-approach">{tr("Discover our approach →")}</ContentLink></div><Features rows={[["heart","Doctor-founded","A medical perspective at every step."],["search","Transparent planning","Understand your options and costs."],["people","Personalised support","Coordination tailored to your needs."]]}/></div></section>}
export function HomeStory(){
 const tr=useCopy();
return <section className="wrap duo" id="our-story"><Photo name="home-about"/><div><p className="eyebrow">{tr("About WELMITY")}</p><h2>{tr("Healthcare beyond borders.")}<br/><em>{tr("Support beyond treatment.")}</em></h2><p>{tr("WELMITY brings together two words — Wellness and Amity — reflecting our belief that healthcare should be guided by compassion, trust and human connection.")}</p><p>{tr("Founded by a doctor, WELMITY connects international patients with healthcare in India, providing personalised support from their first enquiry to their return home.")}</p><ContentLink plain href="/about" className="editorial-link">{tr("Discover WELMITY →")}</ContentLink></div></section>}
function Photo({name}:{name:string}){return <Image className="cinema" src={`/images/website/${name}.png`} width={1484} height={1060} loading={name==='home-about'?'lazy':'eager'} fetchPriority={name==='home-about'?'auto':'high'} alt={useStoryAlt(name)} sizes="(max-width:800px) 100vw, (max-width:2400px) 50vw, 1150px"/>}
export function Head({title,body,action,label,href='#request'}:{title:string;body:string;action?:string;label:string;href?:string}){
 const [first,end]=title.split('|');return <section className="ink-band crest"><div className="wrap duo"><div><p className="eyebrow">{label}</p><h1>{first}{end&&<><br/><em>{end}</em></>}</h1></div><div><p>{body}</p>{action&&<ContentLink plain className="btn btn-primary" href={href}>{action} →</ContentLink>}</div></div></section>
}
export function Moments({title,copy,items,quote}:{title:string;copy:string[];items:string[];quote:string}){
 const tr=useCopy();
return <section className="parchment"><div className="wrap duo"><div><h2>{tr(title)}</h2>{copy.map(p=><p key={p}>{tr(p)}</p>)}<h3>{tr(quote)}</h3></div><div>{items.map(v=><div className="line" key={v}><Icon name="check"/>{tr(v)}</div>)}</div></div></section>}

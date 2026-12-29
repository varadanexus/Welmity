'use client';
import {useCopy} from './edition-context';
import Image from 'next/image';
import {ContentLink as Link} from './edition-context';
import {SymbolIcon} from './symbol';
import hero from '../../public/images/website/why-india-hero.png';
import home from '../../public/images/website/why-india-home.png';
import lab from '../../public/images/website/why-india-lab.png';

export function IndiaPhoto({scene}:{scene:'home'|'hero'|'lab'}){
 const [src,alt]=({home:[home,'A woman speaking with a doctor in a garden courtyard'],hero:[hero,'Hospital architecture in warm evening light'],lab:[lab,'A laboratory professional working with an analyser']} as const)[scene];
 return <Image className="cinema" src={src} alt={'Concept illustration: '+alt} sizes="(max-width: 800px) 100vw, (min-width: 2400px) 1120px, 48vw" loading={scene==='hero'?'eager':'lazy'}/>;
}
export function IndiaStory(){
 const tr=useCopy();
return <section id="india-story" className="parchment"><div className="wrap duo">
 <div><p className="eyebrow">{tr("Healthcare in India")}</p><h2>{tr("Why choose India?")}</h2><h3><em>{tr("Advanced healthcare.")}<br/>{tr("Exceptional possibilities.")}</em></h3>
 <p>{tr("India brings together experienced medical professionals, advanced healthcare infrastructure and competitive treatment options, making it an important destination for international patients exploring specialised care.")}</p>
 <div className="india-points">{(['stethoscope','coins','hospital','clock'] as const).map((name,i)=><span key={name}><SymbolIcon name={name}/>{['Experienced medical specialists','Competitive treatment costs','Advanced medical infrastructure','Potentially shorter waiting times'][i]}</span>)}</div>
 <Link className="btn btn-primary" href="/why-india">{tr("Discover healthcare in India →")}</Link></div><IndiaPhoto scene="home"/>
 </div></section>}

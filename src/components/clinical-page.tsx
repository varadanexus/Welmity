import SiteShell from './site-chrome';
import {RelatedGuides,SearchGraph} from './search-graph';
import ClinicalCopy from './clinical-copy';
import type {Edition} from '../lib/clinical';
import {specialities} from '../lib/specialities';
import {hubFor,hubEditions} from '../lib/server/clinical-public';

export function ClinicalPage({path,edition:e}:{path:string;edition:Edition}){
 const restricted=path==='/treatments/fertility-care'||specialities.some(s=>'/specialities/'+s.slug===path&&s.restricted);
 return <SiteShell><section className="wrap section"><a href={hubFor(path)}>← All guides</a>
  <ClinicalCopy copy={e} restricted={restricted}/>
  <p>By {e.author} · Published <time>{e.publishedOn}</time></p>
  <p>Medically reviewed by {e.reviewer}, {e.qualification} · {e.speciality} · <time>{e.reviewedOn}</time> · Review due <time>{e.expires}</time></p>
  <a className="line" href="/contact">Report a correction without personal medical details →</a>
  <RelatedGuides path={path}/><SearchGraph path={path}/>
 </section></SiteShell>;
}
export async function ReviewedLinks({hub}:{hub:string}){
 const links=(await hubEditions(hub)).flatMap(([path,e])=>e?[<a className="line" key={path} href={path}>{e.title} →</a>]:[]);
 return links.length?<section className="wrap section"><h2>Medically reviewed guides</h2>{links}</section>:null;
}
import SiteShell from './site-chrome';
import {RelatedGuides,SearchGraph} from './search-graph';
import ClinicalCopy from './clinical-copy';
import type {Edition} from '../lib/clinical';
import {specialities,emergency,eligibility} from '../lib/specialities';
import GuideDisclaimer from './guide-disclaimer';
import {hubFor,hubEditions} from '../lib/server/clinical-public';

export function ClinicalPage({path,edition:e}:{path:string;edition:Edition}){
 const restricted=path==='/treatments/fertility-care'||specialities.some(s=>'/specialities/'+s.slug===path&&s.restricted);
 return <SiteShell><section className="wrap section"><a href={hubFor(path)}>← All guides</a>
  {e.information?<article style={{maxWidth:'76ch',overflowWrap:'anywhere'}}>
   <h1>{e.title}</h1><p className="lead">{e.summary}</p><strong>{emergency}</strong>
   {restricted&&<p>{eligibility}</p>}<p style={{whiteSpace:'pre-line'}}>{e.body}</p>
  </article>:<><ClinicalCopy copy={e} restricted={restricted}/>
  <p>By {e.author} · Published <time>{e.publishedOn}</time></p>
  <p>Medically reviewed by {e.reviewer}, {e.qualification} · {e.speciality} · <time>{e.reviewedOn}</time> · Review due <time>{e.expires}</time></p>
  </>}
  <GuideDisclaimer/>
  <a className="line" href="/contact">Report a correction without personal medical details →</a>
  <RelatedGuides path={path}/><SearchGraph path={path}/>
 </section></SiteShell>;
}
export async function ReviewedLinks({hub}:{hub:string}){
 const links=(await hubEditions(hub)).flatMap(([path,e])=>e&&e.information!=='original'?[<a className="line" key={path} href={path}>{e.title} →</a>]:[]);
 return links.length?<section className="wrap section"><h2>Published guides</h2>{links}</section>:null;
}
import { PublicPage,LinkCards } from '../../components/public-page';
import ReadingIndex from '../../components/reading-index';
import {searchMetadata} from '../../lib/server/search-policy';
import {SearchGraph} from '../../components/search-graph';
export function generateMetadata(){return searchMetadata('/knowledge');}
import {ReviewedLinks} from '../../components/clinical-page';
export const dynamic='force-dynamic';
import {hubEditions} from '../../lib/server/clinical-public';
export default async function SearchPage(){
 const managed=(await hubEditions('/knowledge')).filter(([,e])=>e?.information!=='original').map(([path])=>path.split('/')[2]);
 const printable=[['understand-written-estimates','Compare two hospital estimates'],['prepare-for-specialist-review','Prepare for a specialist review'],['continuity-of-care','Print a discharge checklist']];
 return <><PublicPage eyebrow="INFORMED CHOICES" title="Knowledge centre" description="Planning treatment abroad? Compare hospital estimates, prepare for a second opinion and organise follow-up at home. Print your own copy without registering.">
  <ReviewedLinks hub="/knowledge"/><section className="wrap section"><nav aria-label="Printable patient resources">
  {printable.filter(([slug])=>!managed.includes(slug)).map(([slug,label])=><a className="line" key={slug} href={'/knowledge/'+slug}>{label} →</a>)}</nav>
  <ReadingIndex managed={managed}/></section></PublicPage><SearchGraph path="/knowledge"/></>;
}

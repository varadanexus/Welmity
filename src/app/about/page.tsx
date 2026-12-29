import Image from 'next/image';
// Local owner review only. Keep out of published UI until quote and rights approval.
const founder={name:'Dr. Althi Prudhvi',message:['I founded WELMITY with a simple belief — that distance should never stand between a patient and the opportunity to explore quality healthcare.','Our purpose is to make that journey more informed, more personal and less overwhelming for patients and their families.']};
import Content from './view';
import {getPublicCms} from '../../lib/cms-server';
export const dynamic='force-dynamic';
import {searchMetadata} from '../../lib/server/search-policy';
import {SearchGraph} from '../../components/search-graph';
export function generateMetadata(){return searchMetadata('/about');}
export default async function SearchPage(){return <><Content founderSlot={<>{process.env.NODE_ENV==='development'&&<section id="chairman" className="parchment"><div id="founder" className="wrap duo"><Image loading="eager" className="portrait" src="/images/about/chairman.jpg" width={1800} height={1800} sizes="(max-width:800px) 92vw, (max-width:1440px) 40vw, 600px" alt={founder.name}/><div><p className="eyebrow">WELMITY · Leadership</p><h2>From the Chairman&apos;s Desk</h2>{founder.message.map(s=><p key={s}>{s}</p>)}<h3>{founder.name}</h3><strong>Founder, WELMITY</strong><p>Founder &amp; Chairman<br/>Varada Nexus Private Limited</p></div></div></section>}</>} cms={await getPublicCms()}/><SearchGraph path="/about"/></>}

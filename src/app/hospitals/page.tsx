import {Lead} from '../../components/patient-experience';
import type { Metadata } from 'next';
import {PublicPage,LinkCards,Notice} from '../../components/public-page';
import {DirectoryTool} from '../../components/planning-tools';
export const metadata:Metadata={title:"Hospital directory | Welmity",description:"Explore reviewed healthcare institutions in India when approved listings are available."};
import {getCareGuides,getProviders} from '../../lib/catalog-server';
export const dynamic='force-dynamic';
export default async function Page(){const [guides,result]=await Promise.all([getCareGuides(),getProviders('hospital')]);return <PublicPage eyebrow={"FIND CARE"} title={"Hospital directory"} description={"Explore reviewed healthcare institutions in India when approved listings are available."} cta={false}><section className="wrap section"><DirectoryTool kind="hospitals" guides={guides} providers={result.rows} available={result.available}/></section><section id="request" className="wrap section"><p>Ask a coordinator to check credentials, relevant expertise, access, language support and availability. A listing is not confirmation of a partnership or appointment. Your clinician advises on treatment.</p><Lead service="hospital"/></section></PublicPage>}

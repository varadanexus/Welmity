import type { Metadata } from 'next';
import {PublicPage,LinkCards,Notice} from '../../components/public-page';
import {JourneyTool} from '../../components/planning-tools';
export const metadata:Metadata={title:"Second opinion | Welmity",description:"Prepare for an independent specialist review with a clear set of questions."};
import {getCareGuides} from '../../lib/catalog-server';
export const dynamic='force-dynamic';
export default async function Page(){const guides=await getCareGuides();return <PublicPage eyebrow={"INFORMED DECISIONS"} title={"Second opinion"} description={"Prepare for an independent specialist review with a clear set of questions."} cta={true}><section className="wrap section"><JourneyTool guides={guides} mode="opinion"/></section></PublicPage>}

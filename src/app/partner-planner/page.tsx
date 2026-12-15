import type { Metadata } from 'next';
import {PublicPage,LinkCards,Notice} from '../../components/public-page';
import {JourneyTool} from '../../components/planning-tools';
export const metadata:Metadata={title:"Partnership preparation | Welmity",description:"Organize the requirements for a future institutional partnership discussion."};
import {getCareGuides} from '../../lib/catalog-server';
export const dynamic='force-dynamic';
export default async function Page(){const guides=await getCareGuides();return <PublicPage eyebrow={"WORK TOGETHER"} title={"Partnership preparation"} description={"Organize the requirements for a future institutional partnership discussion."} cta={false}><section className="wrap section"><JourneyTool guides={guides} mode="partner"/></section></PublicPage>}

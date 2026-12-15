import type { Metadata } from 'next';
import {PublicPage,LinkCards,Notice} from '../../components/public-page';
import {JourneyTool} from '../../components/planning-tools';
export const metadata:Metadata={title:"Plan your healthcare journey | Welmity",description:"Prepare your care preferences and questions for a future consultation."};
import {getCareGuides} from '../../lib/catalog-server';
export const dynamic='force-dynamic';
export default async function Page(){const guides=await getCareGuides();return <PublicPage eyebrow={"YOUR NEXT STEP"} title={"Plan your healthcare journey"} description={"Prepare your care preferences and questions for a future consultation."} cta={false}><section className="wrap section"><JourneyTool guides={guides}/></section></PublicPage>}

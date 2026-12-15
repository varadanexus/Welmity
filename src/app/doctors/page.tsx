import type { Metadata } from 'next';
import {PublicPage,LinkCards,Notice} from '../../components/public-page';
import {DirectoryTool} from '../../components/planning-tools';
export const metadata:Metadata={title:"Doctor directory | Welmity",description:"Explore reviewed specialist profiles in India when approved listings are available."};
import {getCareGuides,getProviders} from '../../lib/catalog-server';
export const dynamic='force-dynamic';
export default async function Page(){const [guides,result]=await Promise.all([getCareGuides(),getProviders('doctor')]);return <PublicPage eyebrow={"FIND CARE"} title={"Doctor directory"} description={"Explore reviewed specialist profiles in India when approved listings are available."} cta={true}><section className="wrap section"><DirectoryTool kind="doctors" guides={guides} providers={result.rows} available={result.available}/></section></PublicPage>}

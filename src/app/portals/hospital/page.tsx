import type { Metadata } from 'next';
import {PublicPage,LinkCards,Notice} from '../../../components/public-page';
import {PortalTool} from '../../../components/planning-tools';
export const metadata:Metadata={title:"Hospital portal preview | Welmity",description:"Explore the proposed workspace layout without signing in or accessing live data."};
export default function Page(){return <PublicPage eyebrow={"DIGITAL EXPERIENCE"} title={"Hospital portal preview"} description={"Explore the proposed workspace layout without signing in or accessing live data."} cta={false}><section className="wrap section"><PortalTool role="hospital"/></section></PublicPage>}

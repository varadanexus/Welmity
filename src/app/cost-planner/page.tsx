import type { Metadata } from 'next';
import {PublicPage,LinkCards,Notice} from '../../components/public-page';
import {CostTool} from '../../components/planning-tools';
export const metadata:Metadata={title:"Healthcare cost planner | Welmity",description:"Organize your own medical and travel estimates in one transparent worksheet."};
export default function Page(){return <PublicPage eyebrow={"FINANCIAL CLARITY"} title={"Healthcare cost planner"} description={"Organize your own medical and travel estimates in one transparent worksheet."} cta={true}><section className="wrap section"><CostTool/></section></PublicPage>}

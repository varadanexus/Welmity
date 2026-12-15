import type { Metadata } from 'next';
import {PublicPage,LinkCards,Notice} from '../../components/public-page';
import {CompareTool} from '../../components/planning-tools';
export const metadata:Metadata={title:"Compare hospital options | Welmity",description:"Compare verification items for two Indian hospital options using your own written opinions and estimates."};
export default function Page(){return <PublicPage eyebrow={"INDIA / INFORMED CHOICES"} title={"Compare hospital options"} description={"Compare verification items for two Indian hospital options using your own written opinions and estimates."} cta={true}><section className="wrap section"><CompareTool/></section></PublicPage>}

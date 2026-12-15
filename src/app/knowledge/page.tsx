import type { Metadata } from 'next';
import { PublicPage,LinkCards } from '../../components/public-page';
import { articles } from '../../lib/knowledge';
export const metadata:Metadata={title:'Knowledge centre | Welmity',description:'Practical healthcare journey guides for consultations, costs, travel and continuity of care.'};
export default function Page(){return <PublicPage eyebrow="INFORMED CHOICES" title="Knowledge centre" description="Practical, non-clinical guides to help you prepare better questions and make informed arrangements."><section className="wrap section"><LinkCards items={articles.map(x=>({title:x.title,text:x.summary,href:`/knowledge/${x.slug}`,label:'Read guide'}))}/><p className="caption" style={{marginTop:20}}>Editorial planning guides only. They are not clinical advice or a substitute for a professional consultation.</p></section></PublicPage>}

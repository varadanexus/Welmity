import type { Metadata } from 'next';
import { PublicPage,LinkCards } from '../../components/public-page';
import ReadingIndex from '../../components/reading-index';
export const metadata:Metadata={title:'Knowledge centre | Welmity',description:'Practical healthcare journey guides for consultations, costs, travel and continuity of care.'};
export default function Page(){return <PublicPage eyebrow="INFORMED CHOICES" title="Knowledge centre" description="Practical, non-clinical guides to help you prepare better questions and make informed arrangements."><section className="wrap section"><ReadingIndex/></section></PublicPage>}

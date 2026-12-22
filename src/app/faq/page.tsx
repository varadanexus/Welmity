import SiteShell from '../../components/site-chrome';
import {Head} from '../../components/editorial';
import {Questions} from '../../components/questions';
export const metadata={title:'Frequently asked questions | WELMITY'};
export default function Page(){return <SiteShell><Head label="Frequently asked questions" title="Questions on your mind?|We're here to help." body="Every healthcare journey is different. Explore commonly asked questions or connect with our team for guidance tailored to your needs."/><Questions/></SiteShell>}

import PremiumHome from '../components/premium-home';
import {getCareGuides} from '../lib/catalog-server';
export const dynamic='force-dynamic';
export default async function Home(){return <PremiumHome guides={await getCareGuides()}/>}

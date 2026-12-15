import type {Metadata} from 'next';
import PremiumHome from '../components/premium-home';
import {getCareGuides} from '../lib/catalog-server';
import {getPublicCms} from '../lib/cms-server';
import {copyText} from '../lib/cms-fields';
export const dynamic='force-dynamic';
export async function generateMetadata():Promise<Metadata>{const cms=await getPublicCms();return {title:copyText(cms,'seo.home.title'),description:copyText(cms,'seo.home.description'),robots:{index:false,follow:false}};}
export default async function Home(){const [guides,cms]=await Promise.all([getCareGuides(),getPublicCms()]);return <PremiumHome guides={guides} cms={cms}/>}

import type {MetadataRoute} from 'next';
import {specialities} from '../lib/specialities';
import {specialties} from '../lib/public-catalog';
import {articles} from '../lib/knowledge';

// Explicit public English pages only. No portals, admin, test or API paths.
const pages = [
 '/about',
 '/acceptable-use',
 '/accessibility',
 '/compare',
 '/contact',
 '/cookie-policy',
 '/cost-planner',
 '/data-protection',
 '/destinations',
 '/doctors',
 '/faq',
 '/grievance',
 '/hospitals',
 '/how-it-works',
 '/knowledge',
 '/medical-disclaimer',
 '/our-approach',
 '/packages',
 '/',
 '/partner-planner',
 '/partners',
 '/patient-consent',
 '/plan',
 '/privacy',
 '/refund-policy',
 '/second-opinion',
 '/services',
 '/terms',
 '/travel-support',
 '/treatments',
 '/why-india',
 '/destinations/india',
 ...specialities.map(x=>'/specialities/'+x.slug),
 ...specialties.map(x=>'/treatments/'+x.slug),
 ...articles.map(x=>'/knowledge/'+x.slug),
];
export default function sitemap():MetadataRoute.Sitemap {
 return pages.map(path=>({url:new URL(path,'https://www.welmity.com').href}));
}

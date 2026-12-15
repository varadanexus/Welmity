import {notFound} from 'next/navigation';
import Link from 'next/link';
import {getCareCatalog,getProviders} from '../../../lib/catalog-server';
export const dynamic='force-dynamic';
export default async function CatalogDiagnostic(){if(process.env.NODE_ENV==='production')notFound();const [care,hospitals,doctors]=await Promise.all([getCareCatalog(),getProviders('hospital'),getProviders('doctor')]);return <main className="wrap section"><h1>Welmity catalog diagnostic</h1><p>Care guides: {care.source} · {care.rows.length} visible records.</p><p>Hospitals: {hospitals.available?`${hospitals.rows.length} published records`:'not available'}</p><p>Doctors: {doctors.available?`${doctors.rows.length} published records`:'not available'}</p><p>Local preview guides are used until remote catalog activation. No keys or patient data are displayed.</p><Link href="/">Return to homepage</Link></main>}

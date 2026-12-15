import Link from 'next/link';
import SiteShell from '../components/site-chrome';
export default function NotFound(){return <SiteShell><section className="wrap section"><p className="eyebrow">404 / PAGE NOT FOUND</p><h1 style={{fontSize:48}}>This page is not available.</h1><p className="lead">Explore our care guides or return to the Welmity homepage.</p><Link className="btn btn-primary" href="/">Return home →</Link> <Link className="btn btn-outline" href="/treatments">Explore treatments</Link></section></SiteShell>}

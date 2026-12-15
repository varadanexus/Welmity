import type { ReactNode } from 'react';
import SiteShell from './site-chrome';
export default function CatalogShell({children}:{children:ReactNode;active:'treatments'|'destinations'}){return <SiteShell>{children}</SiteShell>}

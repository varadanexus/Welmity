import type { Metadata } from 'next';
import {headers} from 'next/headers';
import {localeOf,direction} from '../lib/locales';
import { origin,releasedLocales } from '../lib/server/search-config.mjs';
import { excluded } from '../lib/server/search-policy';
import type { ReactNode } from 'react';
import './globals.css';
import './luxe.css';
export const metadata: Metadata = {
  title: 'Welmity | Beyond Borders. Closer to Care.',
  description: 'Explore planned healthcare pathways in India, prepare for specialist consultations and plan the practical steps of care across borders.',
  applicationName: 'WELMITY',
  metadataBase: new URL(origin),
  ...excluded,
  openGraph: { title: 'WELMITY — Beyond Borders. Closer to Care.', description: 'International healthcare facilitation · A brand of Varada Nexus Private Limited.', type:'website', siteName:'WELMITY' },
};
export default async function RootLayout({children}: {children: ReactNode}) {
  // Do not opt otherwise static routes into request rendering for an English-only build.
  const lang=releasedLocales.length?localeOf((await headers()).get('x-welmity-language')||'en'):'en';
  return <html lang={lang} dir={direction(lang)}><body>{children}</body></html>;
}

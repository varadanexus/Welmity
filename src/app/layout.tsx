import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import './luxe.css';
export const metadata: Metadata = {
  title: 'Welmity | Beyond Borders. Closer to Care.',
  description: 'Explore planned healthcare pathways in India, prepare for specialist consultations and plan the practical steps of care across borders.',
  applicationName: 'WELMITY',
  metadataBase: new URL('https://www.welmity.com'),
  alternates: { canonical: './' },
  robots: { index: false, follow: false },
  openGraph: { title: 'WELMITY — Beyond Borders. Closer to Care.', description: 'International healthcare facilitation · A brand of Varada Nexus Private Limited.', type:'website', siteName:'WELMITY' },
};
export default function RootLayout({children}: {children: ReactNode}) {
  return <html lang="en"><body>{children}</body></html>;
}

import { notFound } from 'next/navigation';
import { createPublicClient } from '@/lib/supabase/public-client';
export const dynamic = 'force-dynamic';
export default async function ConnectionPage() {
  if (process.env.NODE_ENV !== 'development') notFound();
  let status = 'Not yet tested';
  let title: string | undefined;
  try {
    const {data,error} = await createPublicClient().from('todos').select('title').limit(1);
    if (error) status = error.code === 'PGRST205' || error.code === '42P01' ? 'Test table not available. Awaiting approval for database setup.' : `Read failed (${error.code || 'unknown'}). Check configuration and RLS.`;
    else { title = data?.[0]?.title; status = title ? 'Connection verified: sample row read.' : 'Table accessible; no visible sample row.'; }
  } catch { status = 'Unable to connect. Confirm environment configuration and network.'; }
  return <main className="dev-panel"><h1 style={{fontSize:'2.8rem'}}>Supabase connection</h1><p>{status}</p>{title && <p>Sample title: <code>{title}</code></p>}<a href="/">Return to homepage</a></main>;
}

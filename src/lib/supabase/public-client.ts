import { createClient } from '@supabase/supabase-js';
// Only the publishable key is used; no service role or secret key.
export function createPublicClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || key === 'your_publishable_key') throw new Error('Set the public Supabase configuration in .env.local.');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

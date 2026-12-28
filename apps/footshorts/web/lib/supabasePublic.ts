import { createClient } from '@supabase/supabase-js';

/**
 * Server-side Supabase client for public data (fixtures, entities, standings:
 * anon-readable). Unlike ./supabaseServer it never touches the cookie jar, so
 * a page that reads through it can still be cached and served statically.
 */
export function createPublicSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY');
  return createClient(url, key, { auth: { persistSession: false } });
}

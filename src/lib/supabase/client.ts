import { createBrowserClient } from "@supabase/ssr";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

/**
 * Browser-safe Supabase client using ONLY the public anon key.
 * All queries are subject to PostgreSQL Row Level Security (RLS).
 */
export function createSupabaseBrowserClient() {
  const { url, anonKey } = getPublicSupabaseEnv();
  return createBrowserClient(url, anonKey);
}

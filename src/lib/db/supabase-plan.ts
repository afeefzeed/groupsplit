/**
 * Planned Supabase integration configuration.
 *
 * No Supabase SDK is installed and no credentials are configured in Phase 1.
 * When Phase 2 begins, install `@supabase/supabase-js` and `@supabase/ssr`,
 * populate `.env.local` from `.env.example`, and create separate browser/server clients.
 */

export const SUPABASE_ENV_KEYS = {
  url: "NEXT_PUBLIC_SUPABASE_URL",
  anonKey: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
} as const;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

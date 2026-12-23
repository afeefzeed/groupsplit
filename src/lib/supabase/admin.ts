import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getServerSupabaseEnv } from "@/lib/supabase/env";

/**
 * SERVER-ONLY privileged Supabase client using the service-role key.
 * Protected by both build-time `server-only` and runtime environment checks.
 * Bypasses RLS strictly for auth/credentials tasks. NEVER import in Client Components.
 */
export function createSupabaseAdminClient() {
  const { url, serviceRoleKey } = getServerSupabaseEnv();

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

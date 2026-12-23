import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

/**
 * Server-side Supabase client bound to the incoming request cookies.
 * Protected at build time via `server-only`.
 * Always verify identity with `supabase.auth.getUser()` rather than `getSession()`.
 */
export async function createSupabaseServerClient() {
  const { url, anonKey } = getPublicSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component where mutating cookies is not allowed.
          // Token refresh is handled by `src/proxy.ts`.
        }
      },
    },
  });
}

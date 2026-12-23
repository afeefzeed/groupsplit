import { cache } from "react";
import { redirect } from "next/navigation";
import { isSupabasePublicConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface AuthenticatedMember {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  defaultCurrency: "LKR";
  initials: string;
}

export function getInitials(displayName: string): string {
  const words = displayName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "GS";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ""}${words[words.length - 1][0] ?? ""}`.toUpperCase();
}

/**
 * Verifies the current Supabase Auth session server-side via `getUser()`.
 * Wrapped in React `cache()` so layout + page calls within a single request
 * share ONE verified lookup instead of making duplicate network round-trips.
 * Never trusts unverified cookie payloads (`getSession()`).
 * Returns `null` if unauthenticated or if Supabase is not configured.
 */
export const getAuthenticatedMember = cache(
  async (): Promise<AuthenticatedMember | null> => {
    if (!isSupabasePublicConfigured()) {
      return null;
    }

    try {
      const supabase = await createSupabaseServerClient();
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        return null;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("id, username, display_name, avatar_url, default_currency")
        .eq("id", user.id)
        .single();

      if (!profile) {
        const fallbackName =
          typeof user.user_metadata?.display_name === "string"
            ? user.user_metadata.display_name
            : "GroupSplit Member";
        const fallbackUsername =
          typeof user.user_metadata?.username === "string"
            ? user.user_metadata.username
            : "member";

        return {
          id: user.id,
          username: fallbackUsername,
          displayName: fallbackName,
          avatarUrl: null,
          defaultCurrency: "LKR",
          initials: getInitials(fallbackName),
        };
      }

      return {
        id: profile.id,
        username: profile.username,
        displayName: profile.display_name,
        avatarUrl: profile.avatar_url,
        defaultCurrency: "LKR",
        initials: getInitials(profile.display_name),
      };
    } catch {
      return null;
    }
  },
);

/**
 * Protects Server Components and layouts. Redirects unauthenticated users to `/login`.
 */
export async function requireAuthenticatedMember(
  redirectTo = "/login",
): Promise<AuthenticatedMember> {
  const member = await getAuthenticatedMember();
  if (!member) {
    redirect(redirectTo);
  }
  return member;
}

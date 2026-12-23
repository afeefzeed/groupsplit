import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  isSupabasePublicConfigured,
  isSupabaseServerConfigured,
} from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface AuthenticatedMember {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  defaultCurrency: "LKR";
  initials: string;
  /** True only when a `public.credentials` row exists for this user (never exposes pin_hash). */
  hasPin: boolean;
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
 * share ONE verified lookup. Runs `profiles` and `credentials` existence check
 * in parallel so mandatory PIN enforcement adds zero extra round-trip latency.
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

      const [profileRes, credRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, username, display_name, avatar_url, default_currency")
          .eq("id", user.id)
          .single(),
        isSupabaseServerConfigured()
          ? createSupabaseAdminClient()
              .from("credentials")
              .select("user_id")
              .eq("user_id", user.id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      const profile = profileRes.data;
      const hasPin = Boolean(credRes.data?.user_id);

      if (!profile) {
        const fallbackName =
          typeof user.user_metadata?.display_name === "string"
            ? user.user_metadata.display_name
            : typeof user.user_metadata?.full_name === "string"
              ? user.user_metadata.full_name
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
          hasPin,
        };
      }

      return {
        id: profile.id,
        username: profile.username,
        displayName: profile.display_name,
        avatarUrl: profile.avatar_url,
        defaultCurrency: "LKR",
        initials: getInitials(profile.display_name),
        hasPin,
      };
    } catch {
      return null;
    }
  },
);

/**
 * Protects Server Components and layouts.
 * - Redirects unauthenticated users to `/login`.
 * - Redirects authenticated users without a GroupSplit PIN (e.g., first-time Google OAuth)
 *   to `/setup-pin` so protected routes cannot be bypassed.
 */
export async function requireAuthenticatedMember(
  redirectTo = "/login",
  options: { allowMissingPin?: boolean } = {},
): Promise<AuthenticatedMember> {
  const member = await getAuthenticatedMember();
  if (!member) {
    redirect(redirectTo);
  }
  if (!options.allowMissingPin && !member.hasPin) {
    redirect("/setup-pin");
  }
  return member;
}

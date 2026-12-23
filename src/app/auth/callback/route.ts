import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { isValidInternalRedirect } from "@/lib/auth/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function buildSafeBaseUsername(email: string | undefined, fallbackId: string): string {
  const raw = email?.split("@")[0]?.toLowerCase() ?? fallbackId.slice(0, 8);
  const cleaned = raw.replace(/[^a-z0-9._-]/g, "").slice(0, 18);
  return cleaned.length >= 3 ? cleaned : `user_${fallbackId.slice(0, 6)}`;
}

/**
 * Supabase OAuth callback for Google / Gmail Sign-In.
 * Exchanges the auth code for a session and guarantees one persistent
 * `public.profiles` row exists for the authenticated Google account.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const oauthError = searchParams.get("error");
  const oauthErrorCode = searchParams.get("error_code");
  const nextPath = isValidInternalRedirect(searchParams.get("next"));

  // Prefer forwarded host behind Vercel's reverse proxy in production
  const forwardedHost = request.headers.get("x-forwarded-host");
  const isLocal = process.env.NODE_ENV === "development";
  const redirectBase =
    !isLocal && forwardedHost ? `https://${forwardedHost}` : origin;

  // Handle OAuth / account-linking errors returned by Supabase
  if (oauthError || oauthErrorCode) {
    const safeCode = (oauthErrorCode ?? oauthError ?? "oauth_failed")
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "")
      .slice(0, 48);
    if (nextPath === "/settings") {
      return NextResponse.redirect(
        `${redirectBase}/settings?link_error=${encodeURIComponent(safeCode || "oauth_failed")}`,
      );
    }
    return NextResponse.redirect(`${redirectBase}/login?error=oauth_failed`);
  }

  if (!code) {
    if (nextPath === "/settings") {
      return NextResponse.redirect(
        `${redirectBase}/settings?link_error=access_denied`,
      );
    }
    return NextResponse.redirect(`${redirectBase}/login?error=oauth_missing_code`);
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    return NextResponse.redirect(`${redirectBase}/login?error=oauth_failed`);
  }

  const user = data.user;
  const admin = createSupabaseAdminClient();

  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();

  if (!existingProfile) {
    const baseUsername = buildSafeBaseUsername(user.email, user.id);
    const displayName =
      typeof user.user_metadata?.full_name === "string" &&
      user.user_metadata.full_name.trim().length >= 2
        ? user.user_metadata.full_name.trim().slice(0, 60)
        : typeof user.user_metadata?.name === "string" &&
            user.user_metadata.name.trim().length >= 2
          ? user.user_metadata.name.trim().slice(0, 60)
          : baseUsername;

    let inserted = false;
    for (let attempt = 0; attempt < 4; attempt++) {
      const candidateUsername =
        attempt === 0
          ? baseUsername
          : `${baseUsername.slice(0, 18)}_${randomBytes(2).toString("hex")}`;

      const { error: insertErr } = await admin.from("profiles").insert({
        id: user.id,
        username: candidateUsername,
        display_name: displayName,
        avatar_url:
          typeof user.user_metadata?.avatar_url === "string"
            ? user.user_metadata.avatar_url
            : null,
        default_currency: "LKR",
      });

      if (!insertErr) {
        inserted = true;
        break;
      }
    }

    if (!inserted) {
      return NextResponse.redirect(`${redirectBase}/login?error=profile_create_failed`);
    }
  }

  // Option B: Every Google-authenticated user must create a GroupSplit PIN
  // before accessing protected application routes.
  const { data: existingCred } = await admin
    .from("credentials")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!existingCred) {
    return NextResponse.redirect(
      `${redirectBase}/setup-pin?next=${encodeURIComponent(nextPath)}`,
    );
  }

  return NextResponse.redirect(`${redirectBase}${nextPath}`);
}

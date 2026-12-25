import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isValidInternalRedirect } from "@/lib/auth/validation";
import {
  getPublicSupabaseEnv,
  isSupabasePublicConfigured,
} from "@/lib/supabase/env";

const PROTECTED_PREFIXES = [
  "/admin",
  "/dashboard",
  "/friends",
  "/groups",
  "/hangouts",
  "/balances",
  "/loans",
  "/settlements",
  "/notifications",
  "/settings",
  "/setup-pin",
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Checks locally (0ms, no network call) whether the Supabase auth cookie's
 * access token is missing, malformed, or expiring within `bufferSeconds`.
 * When it still has plenty of time left, proxy can skip the duplicate remote
 * `getUser()` refresh and let the Server Component verify once.
 */
function needsTokenRefresh(
  cookies: Array<{ name: string; value: string }>,
  bufferSeconds = 60,
): boolean {
  try {
    const authCookies = cookies
      .filter((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"))
      .sort((a, b) => a.name.localeCompare(b.name));

    if (authCookies.length === 0) return true;

    let raw = authCookies.map((c) => c.value).join("");
    if (raw.startsWith("base64-")) {
      const b64 = raw.slice(7).replace(/-/g, "+").replace(/_/g, "/");
      raw = atob(b64);
    }

    const parsed = JSON.parse(raw) as {
      access_token?: string;
      expires_at?: number;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof parsed.expires_at === "number") {
      return parsed.expires_at - nowSec <= bufferSeconds;
    }

    if (typeof parsed.access_token === "string") {
      const parts = parsed.access_token.split(".");
      if (parts.length !== 3) return true;
      const payloadJson = atob(parts[1]!.replace(/-/g, "+").replace(/_/g, "/"));
      const payload = JSON.parse(payloadJson) as { exp?: number };
      if (typeof payload.exp === "number") {
        return payload.exp - nowSec <= bufferSeconds;
      }
    }

    return true;
  } catch {
    return true;
  }
}

/**
 * Next.js 16 Proxy:
 * - Refreshes Supabase Auth session cookies whenever the access token is expired
 *   or expiring soon, so protected Server Components never silently bounce the
 *   user back to `/login` -> `/dashboard`.
 * - Performs optimistic redirect to `/login?next=...` for unauthenticated requests
 *   targeting protected routes.
 *
 * Defense-in-depth: Every protected Server Component/layout STILL verifies the user
 * via `supabase.auth.getUser()` inside `requireAuthenticatedMember()`.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!isSupabasePublicConfigured()) {
    if (isProtectedPath(pathname)) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next({ request });
  }

  // Skip remote auth verification on optimistic router prefetches; the actual
  // Server Component navigation still runs full `supabase.auth.getUser()` verification.
  const isPrefetch =
    request.headers.get("next-router-prefetch") === "1" ||
    request.headers.get("purpose") === "prefetch";
  if (isPrefetch) {
    return NextResponse.next({ request });
  }

  const allCookies = request.cookies.getAll();
  const hasAuthCookie = allCookies.some(
    (c) => c.name.startsWith("sb-") && c.name.includes("auth-token"),
  );

  if (!hasAuthCookie) {
    if (isProtectedPath(pathname)) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next({ request });
  }

  // Fast path: access token still has > 60s left, so skip the duplicate remote
  // Auth round-trip and let `src/app/(app)/layout.tsx` verify once.
  if (isProtectedPath(pathname) && !needsTokenRefresh(allCookies)) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  const { url, anonKey } = getPublicSupabaseEnv();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && isProtectedPath(pathname)) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    const redirectRes = NextResponse.redirect(loginUrl);
    for (const cookie of response.cookies.getAll()) {
      redirectRes.cookies.set(cookie);
    }
    return redirectRes;
  }

  if (user && (pathname === "/login" || pathname === "/register")) {
    const nextPath = isValidInternalRedirect(
      request.nextUrl.searchParams.get("next"),
    );
    const redirectRes = NextResponse.redirect(new URL(nextPath, request.url));
    for (const cookie of response.cookies.getAll()) {
      redirectRes.cookies.set(cookie);
    }
    return redirectRes;
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

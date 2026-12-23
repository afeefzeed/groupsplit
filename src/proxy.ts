import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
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
 * Next.js 16 Proxy:
 * - Refreshes Supabase Auth session cookies on incoming requests.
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

  // Fast optimistic check: if no Supabase auth cookie exists at all, redirect
  // immediately without paying a remote network round-trip.
  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));

  if (!hasAuthCookie) {
    if (isProtectedPath(pathname)) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next({ request });
  }

  // For authenticated page navigations, let `src/app/(app)/layout.tsx` perform
  // the single authoritative `supabase.auth.getUser()` check (eliminates the
  // duplicate ~300ms Auth round-trip on every tab click).
  if (isProtectedPath(pathname)) {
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

  if (user && (pathname === "/login" || pathname === "/register")) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

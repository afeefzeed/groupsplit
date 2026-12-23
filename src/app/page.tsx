import { Suspense } from "react";
import { redirect } from "next/navigation";

async function HomeRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const hasOAuthParam =
    typeof params.code === "string" ||
    typeof params.error === "string" ||
    typeof params.error_code === "string";

  // If Supabase falls back to the Site URL (`/`) after Google OAuth or account
  // linking, forward all query parameters to `/auth/callback` instead of
  // silently dropping them.
  if (hasOAuthParam) {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string") {
        qs.set(key, value);
      }
    }
    redirect(`/auth/callback?${qs.toString()}`);
  }

  redirect("/dashboard");
  return null;
}

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={null}>
      <HomeRedirect searchParams={searchParams} />
    </Suspense>
  );
}

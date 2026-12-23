import { Suspense } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { LoginForm } from "@/components/auth/login-form";
import { AppFooter } from "@/components/layout/app-footer";
import { BrandLogo } from "@/components/layout/brand-logo";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { isValidInternalRedirect } from "@/lib/auth/validation";
import { isSupabaseServerConfigured } from "@/lib/supabase/env";

export const metadata = {
  title: "Sign in",
};

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  oauth_missing_code: "Google Sign-In was cancelled or incomplete. Please try again.",
  oauth_failed: "Could not complete Google Sign-In. Please try again.",
  profile_create_failed: "Signed in with Google, but could not finish setting up your profile.",
};

async function LoginFormContainer({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; account_deleted?: string }>;
}) {
  const params = await searchParams;
  const nextPath = isValidInternalRedirect(params.next);
  const isConfigured = isSupabaseServerConfigured();
  const accountDeleted = params.account_deleted === "1";
  const oauthErrorMessage =
    params.error && OAUTH_ERROR_MESSAGES[params.error]
      ? OAUTH_ERROR_MESSAGES[params.error]
      : null;

  return (
    <div className="space-y-4">
      {accountDeleted ? (
        <div
          role="status"
          className="rounded-xl border border-positive/25 bg-positive-soft p-3 text-xs font-medium text-positive"
        >
          Your account has been deleted and your group members have been notified.
        </div>
      ) : null}
      {oauthErrorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative"
        >
          {oauthErrorMessage}
        </div>
      ) : null}
      <LoginForm nextPath={nextPath} isConfigured={isConfigured} />
      <div className="relative">
        <div className="absolute inset-0 flex items-center" aria-hidden="true">
          <div className="w-full border-t border-border" />
        </div>
        <div className="relative flex justify-center">
          <span className="bg-surface-elevated px-2.5 text-xs text-text-muted">or</span>
        </div>
      </div>
      <div className="space-y-2">
        <GoogleSignInButton nextPath={nextPath} disabled={!isConfigured} />
        <p className="text-center text-[11px] text-text-muted">
          New with Google? You&apos;ll choose a personal PIN after signing in.
        </p>
      </div>
    </div>
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  return (
    <div className="min-h-[100dvh] flex flex-col bg-background text-foreground px-4 pt-safe pb-safe">
      <header className="mx-auto flex w-full max-w-md items-center justify-between py-4">
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center rounded-lg focus-visible:outline-2"
        >
          <BrandLogo />
        </Link>
        <ThemeSwitcher variant="icon" />
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-6">
        <Card variant="elevated" padding="lg" className="space-y-5">
          <div className="space-y-2">
            <Badge variant="brand">Member sign in</Badge>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Welcome back
            </h1>
            <p className="text-sm text-text-secondary leading-relaxed">
              Split group bills, hangouts, and loans in LKR — no awkward math.
            </p>
          </div>

          <Suspense
            fallback={
              <div className="h-44 animate-pulse rounded-xl bg-surface-muted" />
            }
          >
            <LoginFormContainer searchParams={searchParams} />
          </Suspense>

          <div className="relative">
            <div className="absolute inset-0 flex items-center" aria-hidden="true">
              <div className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-surface-elevated px-2.5 text-xs text-text-muted">
                New to GroupSplit?
              </span>
            </div>
          </div>

          <Link
            href="/register"
            className={buttonClasses({ variant: "soft", size: "lg", fullWidth: true })}
          >
            Create your account
          </Link>

          <div className="flex items-start gap-2.5 rounded-xl bg-surface-muted p-3 text-xs text-text-secondary">
            <ShieldCheck className="h-4 w-4 shrink-0 text-brand mt-0.5" />
            <p className="leading-relaxed">
              Your PIN is encrypted and protected against repeated wrong attempts.
            </p>
          </div>
        </Card>
      </main>
      <AppFooter className="mt-auto" />
    </div>
  );
}

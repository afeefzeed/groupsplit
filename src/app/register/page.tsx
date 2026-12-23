import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { RegisterForm } from "@/components/auth/register-form";
import { AppFooter } from "@/components/layout/app-footer";
import { BrandLogo } from "@/components/layout/brand-logo";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { isSupabaseServerConfigured } from "@/lib/supabase/env";

export const metadata = {
  title: "Create account",
};

export default function RegisterPage() {
  const isConfigured = isSupabaseServerConfigured();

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
            <Badge variant="brand">Free account</Badge>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Create your account
            </h1>
            <p className="text-sm text-text-secondary leading-relaxed">
              Track shared expenses, hangouts, and loans across all your groups in LKR.
            </p>
          </div>

          <RegisterForm isConfigured={isConfigured} />

          <div className="relative">
            <div className="absolute inset-0 flex items-center" aria-hidden="true">
              <div className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-surface-elevated px-2.5 text-xs text-text-muted">or</span>
            </div>
          </div>

          <div className="space-y-2">
            <GoogleSignInButton
              disabled={!isConfigured}
              label="Sign up with Google"
            />
            <p className="text-center text-[11px] text-text-muted">
              You&apos;ll pick a personal PIN right after connecting Google.
            </p>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl bg-surface-muted p-3 text-xs text-text-secondary">
            <ShieldCheck className="h-4 w-4 shrink-0 text-brand mt-0.5" />
            <p className="leading-relaxed">
              Your PIN is encrypted privately — no one else can ever see or change it.
            </p>
          </div>

          <div className="relative">
            <div className="absolute inset-0 flex items-center" aria-hidden="true">
              <div className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-surface-elevated px-2.5 text-xs text-text-muted">
                Already have an account?
              </span>
            </div>
          </div>

          <Link
            href="/login"
            className={buttonClasses({ variant: "soft", fullWidth: true })}
          >
            Sign in instead
          </Link>
        </Card>
      </main>
      <AppFooter className="mt-auto" />
    </div>
  );
}

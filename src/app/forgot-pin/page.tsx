import Link from "next/link";
import { ArrowLeft, KeyRound, ShieldCheck } from "lucide-react";
import { AppFooter } from "@/components/layout/app-footer";
import { BrandLogo } from "@/components/layout/brand-logo";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const metadata = {
  title: "PIN Recovery",
};

export default function ForgotPinPage() {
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
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand-soft-foreground">
            <KeyRound className="h-6 w-6" />
          </div>

          <div className="space-y-2">
            <Badge variant="neutral">Safe recovery policy</Badge>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              PIN recovery
            </h1>
            <p className="text-sm text-text-secondary leading-relaxed">
              For your security, GroupSplit administrators can{" "}
              <strong className="text-foreground">never</strong> view, reset, or
              assign your PIN directly.
            </p>
          </div>

          <div className="space-y-2.5 rounded-2xl border border-border bg-surface-muted/60 p-4 text-xs text-text-secondary leading-relaxed">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 shrink-0 text-brand mt-0.5" />
              <p>
                <strong className="text-foreground">If you are signed in:</strong>{" "}
                Go to <strong>Settings → Security</strong> to change your PIN
                after verifying your current PIN.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 shrink-0 text-brand mt-0.5" />
              <p>
                <strong className="text-foreground">
                  If you are locked out:
                </strong>{" "}
                Wait 15 minutes for automatic brute-force lockout expiry.
                Self-service recovery using one-time recovery codes or a
                verified email/OTP channel is planned next.
              </p>
            </div>
          </div>

          <Link
            href="/login"
            className={buttonClasses({
              variant: "soft",
              size: "lg",
              fullWidth: true,
            })}
          >
            <ArrowLeft className="h-4 w-4" />
            Back to sign in
          </Link>
        </Card>
      </main>
      <AppFooter className="mt-auto" />
    </div>
  );
}

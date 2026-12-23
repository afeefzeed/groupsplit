import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { KeyRound, ShieldCheck } from "lucide-react";
import { SetupPinForm } from "@/components/auth/setup-pin-form";
import { AppFooter } from "@/components/layout/app-footer";
import { BrandLogo } from "@/components/layout/brand-logo";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { logoutAction } from "@/lib/auth/actions";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { isValidInternalRedirect } from "@/lib/auth/validation";

export const metadata = {
  title: "Set up your PIN",
};

async function SetupPinGate({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = isValidInternalRedirect(params.next);

  // Unauthenticated users are redirected to /login?next=/setup-pin
  const member = await requireAuthenticatedMember("/login?next=/setup-pin", {
    allowMissingPin: true,
  });

  // Users who already completed PIN setup cannot re-run /setup-pin
  if (member.hasPin) {
    redirect(nextPath);
  }

  return (
    <>
      <div className="space-y-2">
        <Badge variant="brand">Final step</Badge>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Create your GroupSplit PIN
        </h1>
        <p className="text-sm text-text-secondary leading-relaxed">
          Your Google account is verified. To keep your shared balances secure,
          every GroupSplit member creates their own private 4–6 digit PIN before
          entering the app.
        </p>
      </div>

      <SetupPinForm nextPath={nextPath} />

      <div className="flex items-start gap-2.5 rounded-xl bg-surface-muted p-3 text-xs text-text-secondary">
        <ShieldCheck className="h-4 w-4 shrink-0 text-brand mt-0.5" />
        <p className="leading-relaxed">
          Your PIN is hashed server-side with salted scrypt. Group admins can
          never view, set, or reset your PIN.
        </p>
      </div>

      <form action={logoutAction} className="pt-1">
        <Button type="submit" variant="ghost" fullWidth size="sm">
          Sign out and use a different account
        </Button>
      </form>
    </>
  );
}

export default function SetupPinPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  return (
    <div className="min-h-[100dvh] flex flex-col bg-background text-foreground px-4 pt-safe pb-safe">
      <header className="mx-auto flex w-full max-w-md items-center justify-between py-4">
        <Link
          href="/setup-pin"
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

          <Suspense
            fallback={
              <div className="h-48 animate-pulse rounded-xl bg-surface-muted" />
            }
          >
            <SetupPinGate searchParams={searchParams} />
          </Suspense>
        </Card>
      </main>
      <AppFooter className="mt-auto" />
    </div>
  );
}

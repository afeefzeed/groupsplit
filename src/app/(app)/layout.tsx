import { Suspense } from "react";
import { Megaphone, ShieldBan, Wrench } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { SignOutButton } from "@/components/settings/account-forms";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function AuthenticatedAppShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const [member, supabase] = await Promise.all([
    requireAuthenticatedMember("/login"),
    createSupabaseServerClient(),
  ]);

  const [{ data: settings }, { data: profile }] = await Promise.all([
    supabase
      .from("app_settings")
      .select("announcement_text, announcement_enabled, maintenance_mode")
      .eq("id", 1)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("is_platform_admin, suspended_at")
      .eq("id", member.id)
      .maybeSingle(),
  ]);

  const isPlatformAdmin = Boolean(profile?.is_platform_admin);
  const isSuspended = Boolean(profile?.suspended_at) && !isPlatformAdmin;
  const isMaintenance = Boolean(settings?.maintenance_mode) && !isPlatformAdmin;
  const showBanner =
    Boolean(settings?.announcement_enabled) &&
    Boolean(settings?.announcement_text?.trim());

  if (isSuspended) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4 py-10">
        <Card padding="lg" className="w-full max-w-md space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-negative-soft text-negative">
            <ShieldBan className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              Account suspended
            </h1>
            <p className="text-sm text-text-secondary">
              Your GroupSplit account has been temporarily suspended by the owner.
            </p>
          </div>
          <SignOutButton fullWidth />
        </Card>
      </div>
    );
  }

  if (isMaintenance) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4 py-10">
        <Card padding="lg" className="w-full max-w-md space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand-soft-foreground">
            <Wrench className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              We&apos;ll be right back
            </h1>
            <p className="text-sm text-text-secondary">
              {settings?.announcement_text?.trim() ||
                "GroupSplit is currently under brief maintenance. Please check back soon."}
            </p>
          </div>
          <SignOutButton fullWidth />
        </Card>
      </div>
    );
  }

  return (
    <AppShell member={member}>
      {showBanner ? (
        <div
          role="status"
          className="mb-4 flex items-start gap-2.5 rounded-2xl border border-brand/25 bg-brand-soft/60 px-3.5 py-2.5 text-xs font-medium text-foreground"
        >
          <Megaphone className="h-4 w-4 shrink-0 text-brand mt-0.5" />
          <p className="min-w-0 break-words">{settings?.announcement_text?.trim()}</p>
        </div>
      ) : null}
      {children}
    </AppShell>
  );
}

function ShellFallback() {
  return (
    <div className="min-h-[100dvh] bg-background px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-6xl space-y-5">
        <Skeleton className="h-10 w-44" />
        <Skeleton className="h-40 w-full rounded-[var(--radius-card)]" />
        <div className="grid grid-cols-2 gap-3">
          <Skeleton className="h-28 w-full rounded-[var(--radius-card)]" />
          <Skeleton className="h-28 w-full rounded-[var(--radius-card)]" />
        </div>
      </div>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <AuthenticatedAppShell>{children}</AuthenticatedAppShell>
    </Suspense>
  );
}

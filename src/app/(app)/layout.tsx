import { Suspense } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAuthenticatedMember } from "@/lib/auth/session";

async function AuthenticatedAppShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const member = await requireAuthenticatedMember("/login");
  return <AppShell member={member}>{children}</AppShell>;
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

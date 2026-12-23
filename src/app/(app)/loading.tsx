import { Skeleton } from "@/components/ui/skeleton";

/**
 * Instant nested loading skeleton rendered INSIDE the authenticated AppShell
 * so mobile bottom nav and desktop sidebar stay anchored during transitions.
 */
export default function AppRouteLoading() {
  return (
    <div className="space-y-5 animate-fade-in" aria-busy="true" aria-label="Loading page">
      <div className="space-y-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Skeleton className="h-28 w-full rounded-[var(--radius-card)]" />
        <Skeleton className="h-28 w-full rounded-[var(--radius-card)]" />
        <Skeleton className="h-28 w-full rounded-[var(--radius-card)]" />
      </div>
      <Skeleton className="h-56 w-full rounded-[var(--radius-card)]" />
    </div>
  );
}

import Link from "next/link";
import { CalendarDays, ChevronRight, MapPin } from "lucide-react";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatLKR } from "@/lib/utils/currency";
import type { HangoutSummary } from "@/types";

const statusMeta: Record<
  HangoutSummary["status"],
  { label: string; variant: BadgeVariant }
> = {
  open: { label: "Open", variant: "brand" },
  settling: { label: "Settling", variant: "warning" },
  settled: { label: "Settled", variant: "positive" },
};

export function HangoutsPreview({ hangouts }: { hangouts: HangoutSummary[] }) {
  return (
    <Card padding="md">
      <CardHeader className="mb-3">
        <div>
          <CardTitle>Recent hangouts</CardTitle>
          <CardDescription>Outings and shared trip moments</CardDescription>
        </div>
        <Link
          href="/hangouts"
          className="inline-flex min-h-11 items-center gap-1 -mr-2 px-2 text-xs font-medium text-brand hover:underline whitespace-nowrap"
        >
          View all
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </CardHeader>

      <div className="divide-y divide-border/80 -mx-1">
        {hangouts.map((hangout) => {
          const meta = statusMeta[hangout.status];
          return (
            <Link
              key={hangout.id}
              href="/hangouts"
              className="flex items-start justify-between gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-surface-muted/70"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-foreground truncate max-w-full">
                    {hangout.title}
                  </p>
                  <Badge variant={meta.variant}>{meta.label}</Badge>
                </div>
                <p className="text-xs text-text-secondary truncate">
                  {hangout.groupName} · {hangout.attendeeCount} people
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-text-muted">
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="h-3 w-3 shrink-0" />
                    {hangout.dateLabel}
                  </span>
                  <span className="inline-flex items-center gap-1 truncate">
                    <MapPin className="h-3 w-3 shrink-0" />
                    {hangout.location}
                  </span>
                </div>
              </div>

              <div className="shrink-0 text-right pt-0.5">
                <p className="text-sm font-semibold text-foreground tabular-nums">
                  {formatLKR(hangout.totalSpendLKR)}
                </p>
                <p className="text-[11px] text-text-muted">Total bill</p>
              </div>
            </Link>
          );
        })}
      </div>
    </Card>
  );
}

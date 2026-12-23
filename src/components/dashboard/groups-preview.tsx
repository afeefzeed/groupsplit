import Link from "next/link";
import { ChevronRight, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatLKR } from "@/lib/utils/currency";
import { cn } from "@/lib/utils/cn";
import type { GroupSummary } from "@/types";

const accentBg: Record<GroupSummary["accent"], string> = {
  teal: "bg-brand-soft text-brand-soft-foreground",
  amber: "bg-warning-soft text-warning",
  rose: "bg-negative-soft text-negative",
  slate: "bg-surface-muted text-text-secondary",
};

export function GroupsPreview({ groups }: { groups: GroupSummary[] }) {
  return (
    <Card padding="md">
      <CardHeader className="mb-3">
        <div>
          <CardTitle>My groups</CardTitle>
          <CardDescription>Sample balances across friend circles</CardDescription>
        </div>
        <Link
          href="/groups"
          className="inline-flex min-h-11 items-center gap-1 -mr-2 px-2 text-xs font-medium text-brand hover:underline whitespace-nowrap"
        >
          View all
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </CardHeader>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {groups.map((group) => {
          const isOwed = group.netBalanceLKR > 0;
          const isOwing = group.netBalanceLKR < 0;

          return (
            <Link
              key={group.id}
              href="/groups"
              className="group flex flex-col justify-between gap-3 rounded-2xl border border-border bg-background/60 p-3.5 transition-colors duration-150 hover:border-border-strong hover:bg-surface-muted/60"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={cn(
                      "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                      accentBg[group.accent],
                    )}
                  >
                    <Users className="h-[18px] w-[18px]" strokeWidth={1.9} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {group.name}
                    </p>
                    <p className="truncate text-xs text-text-muted">
                      {group.category} · {group.memberCount} members
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/70">
                <span className="text-xs text-text-muted truncate">
                  {group.lastActivityLabel}
                </span>
                <div className="text-right shrink-0">
                  <p
                    className={cn(
                      "text-sm font-semibold tabular-nums",
                      isOwed
                        ? "text-positive"
                        : isOwing
                          ? "text-negative"
                          : "text-text-secondary",
                    )}
                  >
                    {formatLKR(group.netBalanceLKR, { showSign: true })}
                  </p>
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      <div className="mt-3 flex justify-end">
        <Badge variant="neutral">Sample figures · LKR</Badge>
      </div>
    </Card>
  );
}

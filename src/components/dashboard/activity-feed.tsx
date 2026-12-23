import {
  ArrowLeftRight,
  CalendarDays,
  Receipt,
  Users,
} from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils/cn";
import { formatLKR } from "@/lib/utils/currency";
import type { ActivityItem, ActivityType } from "@/types";

const iconMap: Record<ActivityType, typeof Receipt> = {
  expense: Receipt,
  settlement: ArrowLeftRight,
  hangout: CalendarDays,
  group: Users,
};

export function ActivityFeed({ activities }: { activities: ActivityItem[] }) {
  return (
    <Card padding="md">
      <CardHeader className="mb-2">
        <div>
          <CardTitle>Recent activity</CardTitle>
          <CardDescription>Illustrative feed preview</CardDescription>
        </div>
      </CardHeader>

      <ul className="divide-y divide-border/80">
        {activities.map((item) => {
          const Icon = iconMap[item.type];
          const isIn = item.direction === "in";
          const isOut = item.direction === "out";

          return (
            <li key={item.id} className="flex items-start gap-3 py-3">
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                  isIn
                    ? "bg-positive-soft text-positive"
                    : isOut
                      ? "bg-negative-soft text-negative"
                      : "bg-surface-muted text-text-secondary",
                )}
              >
                <Icon className="h-4 w-4" strokeWidth={1.9} />
              </span>

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium text-foreground leading-snug">
                    {item.title}
                  </p>
                  {typeof item.amountLKR === "number" ? (
                    <span
                      className={cn(
                        "shrink-0 text-sm font-semibold tabular-nums",
                        isIn ? "text-positive" : "text-negative",
                      )}
                    >
                      {formatLKR(item.amountLKR, { showSign: true })}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-text-secondary truncate">
                  {item.subtitle}
                </p>
                <p className="text-[11px] text-text-muted">
                  {item.timestampLabel}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

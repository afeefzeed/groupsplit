import { ArrowDownLeft, ArrowUpRight, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatLKR, formatLKRParts } from "@/lib/utils/currency";

export interface BalanceOverviewProps {
  netBalanceLKR: number;
  owedToYouLKR: number;
  youOweLKR: number;
}

export function BalanceOverview({
  netBalanceLKR,
  owedToYouLKR,
  youOweLKR,
}: BalanceOverviewProps) {
  const netParts = formatLKRParts(netBalanceLKR);
  const isPositive = netBalanceLKR >= 0;

  return (
    <section aria-label="Balance summary" className="space-y-3">
      {/* Hero Net Balance Card — mobile-first stacked layout */}
      <Card
        variant="elevated"
        padding="lg"
        className="relative overflow-hidden border-brand/20 bg-gradient-to-br from-brand-soft/75 via-card to-card dark:from-brand-soft/80 dark:via-card dark:to-card"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-14 h-40 w-40 rounded-full bg-brand/10 blur-2xl"
        />

        <div className="relative space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">
                Net balance
              </span>
              <Badge variant={isPositive ? "positive" : "negative"}>
                {isPositive ? "Overall owed to you" : "Overall you owe"}
              </Badge>
            </div>
            <Badge variant="neutral" className="text-[11px]">
              <Info className="h-3 w-3" />
              Sample data
            </Badge>
          </div>

          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-sm sm:text-base font-medium text-text-secondary">
              {netParts.currency}
            </span>
            <p className="text-[34px] sm:text-[42px] font-semibold tracking-tight leading-none text-foreground tabular-nums">
              {netParts.sign}
              {netParts.value}
            </p>
          </div>

          <p className="text-xs sm:text-sm text-text-secondary leading-relaxed max-w-xl">
            Illustrative preview figures only. Live balance calculations and
            Supabase syncing will be enabled in Phase 2.
          </p>
        </div>
      </Card>

      {/* Owed to me & I owe — 2-column compact split on 360px+ with graceful wrapping */}
      <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-3">
        <Card padding="md" className="flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-secondary">
              Owed to me
            </span>
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-positive-soft text-positive"
            >
              <ArrowDownLeft className="h-4 w-4" />
            </span>
          </div>
          <div className="space-y-0.5 min-w-0">
            <p className="text-lg sm:text-2xl font-semibold tracking-tight text-positive tabular-nums truncate">
              {formatLKR(owedToYouLKR)}
            </p>
            <p className="text-xs text-text-muted">Across 2 sample groups</p>
          </div>
        </Card>

        <Card padding="md" className="flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-secondary">
              I owe
            </span>
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-negative-soft text-negative"
            >
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </div>
          <div className="space-y-0.5 min-w-0">
            <p className="text-lg sm:text-2xl font-semibold tracking-tight text-negative tabular-nums truncate">
              {formatLKR(youOweLKR)}
            </p>
            <p className="text-xs text-text-muted">Across 2 sample groups</p>
          </div>
        </Card>
      </div>
    </section>
  );
}

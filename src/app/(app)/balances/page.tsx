import { ArrowDownLeft, ArrowUpRight, Scale } from "lucide-react";
import { MarkAsPaidButton } from "@/components/balances/mark-paid-sheet";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { loadUserLedgerSnapshot } from "@/lib/data/live-queries";
import { formatLKRMinor } from "@/lib/domain/money";

export const metadata = {
  title: "Balances",
};

export default async function BalancesPage() {
  const member = await requireAuthenticatedMember("/login?next=/balances");
  const snapshot = await loadUserLedgerSnapshot(member.id);

  const isSettled =
    snapshot.iHaveToGive.length === 0 &&
    snapshot.theyHaveToGiveMe.length === 0;

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Balances"
        description="Consolidated across all your groups. Pending or rejected claims never change balances."
      />

      {/* Summary row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card padding="md">
          <p className="text-xs font-medium text-text-muted">I Have to Give</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-negative">
            {formatLKRMinor(snapshot.totalToGiveMinor)}
          </p>
        </Card>
        <Card padding="md">
          <p className="text-xs font-medium text-text-muted">They Have to Give Me</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-positive">
            {formatLKRMinor(snapshot.totalToReceiveMinor)}
          </p>
        </Card>
        <Card padding="md" className="border-brand/25">
          <p className="text-xs font-medium text-text-muted">Net Balance</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {formatLKRMinor(snapshot.netMinor, { showSign: snapshot.netMinor !== 0 })}
          </p>
        </Card>
      </div>

      {isSettled ? (
        <EmptyState
          icon={<Scale className="h-6 w-6" />}
          title="All settled up"
          description="You have no outstanding confirmed debts across any of your groups right now."
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
          {/* I Have to Give */}
          <Card padding="md" className="space-y-3">
            <CardHeader className="mb-1">
              <div>
                <CardTitle>I Have to Give</CardTitle>
                <CardDescription>Amounts you owe friends</CardDescription>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-negative-soft text-negative">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </CardHeader>

            {snapshot.iHaveToGive.length === 0 ? (
              <p className="text-sm text-text-muted py-3">
                You do not owe anyone right now.
              </p>
            ) : (
              <ul className="divide-y divide-border/80">
                {snapshot.iHaveToGive.map((debt) => (
                  <li
                    key={`${debt.groupId}-${debt.toUserId}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {debt.toName}
                      </p>
                      <p className="text-xs text-text-muted truncate">
                        {debt.groupName}
                      </p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <p className="text-base font-semibold tabular-nums text-negative">
                        {formatLKRMinor(debt.amountMinor)}
                      </p>
                      <MarkAsPaidButton
                        groupId={debt.groupId}
                        groupName={debt.groupName}
                        toUserId={debt.toUserId}
                        toName={debt.toName}
                        maxAmountMinor={debt.amountMinor}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* They Have to Give Me */}
          <Card padding="md" className="space-y-3">
            <CardHeader className="mb-1">
              <div>
                <CardTitle>They Have to Give Me</CardTitle>
                <CardDescription>Amounts friends owe you</CardDescription>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-positive-soft text-positive">
                <ArrowDownLeft className="h-4 w-4" />
              </span>
            </CardHeader>

            {snapshot.theyHaveToGiveMe.length === 0 ? (
              <p className="text-sm text-text-muted py-3">
                No one owes you right now.
              </p>
            ) : (
              <ul className="divide-y divide-border/80">
                {snapshot.theyHaveToGiveMe.map((debt) => (
                  <li
                    key={`${debt.groupId}-${debt.fromUserId}`}
                    className="flex items-center justify-between gap-3 py-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {debt.fromName}
                      </p>
                      <p className="text-xs text-text-muted truncate">
                        {debt.groupName}
                      </p>
                    </div>
                    <p className="shrink-0 text-base font-semibold tabular-nums text-positive">
                      {formatLKRMinor(debt.amountMinor)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

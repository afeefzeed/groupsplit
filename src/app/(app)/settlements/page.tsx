import { ArrowLeftRight } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import {
  CancelClaimButton,
  SettlementResponseButtons,
} from "@/components/settlements/settlement-actions";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { loadUserLedgerSnapshot } from "@/lib/data/live-queries";
import { formatLKRMinor } from "@/lib/domain/money";
import { formatSLDate } from "@/lib/utils/date";

export const metadata = {
  title: "Settlements",
};

const statusBadgeVariant: Record<string, BadgeVariant> = {
  pending: "warning",
  confirmed: "positive",
  rejected: "negative",
  cancelled: "neutral",
  reversed: "neutral",
};

export default async function SettlementsPage() {
  const member = await requireAuthenticatedMember("/login?next=/settlements");
  const snapshot = await loadUserLedgerSnapshot(member.id);

  const awaitingMyConfirmation = snapshot.settlements.filter(
    (s) => s.status === "pending" && s.to_user_id === member.id,
  );
  const myPendingOutgoing = snapshot.settlements.filter(
    (s) => s.status === "pending" && s.from_user_id === member.id,
  );
  const history = snapshot.settlements.filter((s) => s.status !== "pending");

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Settlements"
        description="Track partial payments and confirm repayments. No money moves inside GroupSplit."
      />

      {snapshot.settlements.length === 0 ? (
        <EmptyState
          icon={<ArrowLeftRight className="h-6 w-6" />}
          title="No payment claims yet"
          description="When you owe a friend, open Balances and tap Mark as Paid to record a full or partial repayment."
        />
      ) : (
        <div className="space-y-5">
          {awaitingMyConfirmation.length > 0 ? (
            <Card padding="md" className="space-y-3 border-brand/30">
              <CardHeader className="mb-1">
                <div>
                  <CardTitle>Awaiting your confirmation</CardTitle>
                  <CardDescription>
                    Only you (the creditor) can confirm receiving these payments.
                  </CardDescription>
                </div>
                <Badge variant="warning">{awaitingMyConfirmation.length} pending</Badge>
              </CardHeader>

              <ul className="divide-y divide-border/80">
                {awaitingMyConfirmation.map((s) => (
                  <li key={s.id} className="py-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground">
                          {s.from_name} says they paid you
                        </p>
                        <p className="text-xs text-text-muted">
                          {s.group_name}
                          {s.reference_note ? ` · ${s.reference_note}` : ""}
                        </p>
                      </div>
                      <p className="shrink-0 text-base font-semibold tabular-nums text-foreground">
                        {formatLKRMinor(s.amount_lkr_minor)}
                      </p>
                    </div>
                    <SettlementResponseButtons settlementId={s.id} />
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {myPendingOutgoing.length > 0 ? (
            <Card padding="md" className="space-y-3">
              <CardHeader className="mb-1">
                <div>
                  <CardTitle>Your pending claims</CardTitle>
                  <CardDescription>
                    Waiting for confirmation — balances have not changed yet.
                  </CardDescription>
                </div>
              </CardHeader>
              <ul className="divide-y divide-border/80">
                {myPendingOutgoing.map((s) => (
                  <li
                    key={s.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">
                        Paid {s.to_name}
                      </p>
                      <p className="text-xs text-text-muted">{s.group_name}</p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3">
                      <p className="text-sm font-semibold tabular-nums text-foreground">
                        {formatLKRMinor(s.amount_lkr_minor)}
                      </p>
                      <CancelClaimButton settlementId={s.id} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card padding="md" className="space-y-3">
            <CardHeader className="mb-1">
              <div>
                <CardTitle>Payment history</CardTitle>
                <CardDescription>Immutable record of confirmed and rejected claims</CardDescription>
              </div>
            </CardHeader>
            {history.length === 0 ? (
              <p className="text-sm text-text-muted py-3">
                No completed settlements yet.
              </p>
            ) : (
              <ul className="divide-y divide-border/80">
                {history.map((s) => (
                  <li
                    key={s.id}
                    className="flex items-start justify-between gap-3 py-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-foreground">
                          {s.from_name} → {s.to_name}
                        </p>
                        <Badge variant={statusBadgeVariant[s.status] ?? "neutral"}>
                          {s.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-text-muted">
                        {s.group_name} · {formatSLDate(s.created_at)}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                      {formatLKRMinor(s.amount_lkr_minor)}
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

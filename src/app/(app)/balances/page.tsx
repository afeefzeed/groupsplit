import Link from "next/link";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, MessageCircle, Scale, Sparkles } from "lucide-react";
import { MarkAsPaidButton } from "@/components/balances/mark-paid-sheet";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { loadUserLedgerSnapshot } from "@/lib/data/live-queries";
import { aggregateBalancesByPerson } from "@/lib/domain/balances";
import { formatLKRMinor } from "@/lib/domain/money";
import { simplifyDebtsMinor } from "@/lib/domain/simplify-debts";

export const metadata = {
  title: "Balances",
};

export default async function BalancesPage() {
  const member = await requireAuthenticatedMember("/login?next=/balances");
  const snapshot = await loadUserLedgerSnapshot(member.id);

  const byPerson = aggregateBalancesByPerson(member.id, snapshot.debts);
  const simplified = simplifyDebtsMinor(snapshot.debts);

  const isSettled =
    byPerson.iHaveToGiveByPerson.length === 0 &&
    byPerson.theyHaveToGiveMeByPerson.length === 0;

  const nameOf = (uid: string) =>
    snapshot.profileMap.get(uid)?.display_name ?? "Member";
  const usernameOf = (uid: string) =>
    snapshot.profileMap.get(uid)?.username ?? "member";
  const groupNameOf = (gid: string) =>
    snapshot.groupNameMap.get(gid) ?? "Friends hangout";
  const isRealGroup = (gid: string) => Boolean(gid) && snapshot.groupNameMap.has(gid);

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Balances"
        description="Net totals by person."
      />

      {/* To Give & To Receive summary */}
      <div className="grid grid-cols-2 gap-3">
        <Card padding="md">
          <p className="text-xs font-medium text-text-muted">To Give</p>
          <p className="mt-1 text-xl sm:text-2xl font-semibold tabular-nums text-negative">
            {formatLKRMinor(byPerson.totalToGiveMinor)}
          </p>
        </Card>
        <Card padding="md">
          <p className="text-xs font-medium text-text-muted">To Receive</p>
          <p className="mt-1 text-xl sm:text-2xl font-semibold tabular-nums text-positive">
            {formatLKRMinor(byPerson.totalToReceiveMinor)}
          </p>
        </Card>
      </div>

      {/* Smart debt simplification suggestion (only when transfers can be reduced) */}
      {simplified.savedCount > 0 ? (
        <Card padding="md" className="space-y-3 border-brand/25 bg-brand-soft/30">
          <CardHeader className="mb-0">
            <div className="flex items-start gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <CardTitle>Smart settle plan</CardTitle>
                <CardDescription>
                  Reduce {simplified.originalCount} debts to just{" "}
                  {simplified.simplifiedCount} transfer
                  {simplified.simplifiedCount === 1 ? "" : "s"}.
                </CardDescription>
              </div>
            </div>
            <Badge variant="brand">Save {simplified.savedCount}</Badge>
          </CardHeader>
          <ul className="divide-y divide-border/70">
            {simplified.transfers.map((t) => (
              <li
                key={`${t.fromUserId}-${t.toUserId}`}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0 text-foreground">
                  <span className="font-medium truncate">
                    {t.fromUserId === member.id ? "You" : nameOf(t.fromUserId)}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                  <span className="font-medium truncate">
                    {t.toUserId === member.id ? "You" : nameOf(t.toUserId)}
                  </span>
                </span>
                <span className="font-semibold tabular-nums text-foreground">
                  {formatLKRMinor(t.amountMinor)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {isSettled ? (
        <EmptyState
          icon={<Scale className="h-6 w-6" />}
          title="All settled up"
          description="You have no outstanding confirmed balances with anyone right now."
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
          {/* I Have to Give — one net entry per person */}
          <Card padding="md" className="space-y-3">
            <CardHeader className="mb-1">
              <div>
                <CardTitle>I Have to Give</CardTitle>
                <CardDescription>Total net amount you owe each person</CardDescription>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-negative-soft text-negative">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </CardHeader>

            {byPerson.iHaveToGiveByPerson.length === 0 ? (
              <p className="text-sm text-text-muted py-3">
                You do not owe anyone right now.
              </p>
            ) : (
              <ul className="divide-y divide-border/80">
                {byPerson.iHaveToGiveByPerson.map((person) => {
                  const personName = nameOf(person.personId);
                  const oweOptions = person.groups
                    .filter((g) => g.signedMinor < 0)
                    .sort((a, b) => a.signedMinor - b.signedMinor)
                    .map((g) => ({
                      groupId: g.groupId,
                      groupName: groupNameOf(g.groupId),
                      maxAmountMinor: Math.abs(g.signedMinor),
                    }));

                  const pendingClaims = snapshot.settlements.filter(
                    (s) =>
                      s.status === "pending" &&
                      s.from_user_id === member.id &&
                      s.to_user_id === person.personId,
                  );
                  const hasPendingClaim = pendingClaims.length > 0;
                  const pendingTotalMinor = pendingClaims.reduce(
                    (sum, s) => sum + s.amount_lkr_minor,
                    0,
                  );

                  return (
                    <li
                      key={person.personId}
                      className="flex flex-col gap-2.5 py-3.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-semibold text-foreground">
                              {personName}
                            </p>
                            {hasPendingClaim ? (
                              <Badge variant="brand">
                                Pending {formatLKRMinor(pendingTotalMinor)}
                              </Badge>
                            ) : null}
                          </div>
                          <p className="text-xs text-text-muted truncate">
                            @{usernameOf(person.personId)}
                          </p>
                        </div>
                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <p className="text-base font-semibold tabular-nums text-negative">
                            {formatLKRMinor(Math.abs(person.netMinor))}
                          </p>
                          {oweOptions.length > 0 ? (
                            <MarkAsPaidButton
                              groups={oweOptions}
                              toUserId={person.personId}
                              toName={personName}
                              hasPendingClaim={hasPendingClaim}
                            />
                          ) : null}
                        </div>
                      </div>

                      {person.groups.length >= 1 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {person.groups.map((slice) => (
                            <Link
                              key={slice.groupId}
                              href={isRealGroup(slice.groupId) ? `/groups/${slice.groupId}` : "/hangouts"}
                              className="inline-flex items-center gap-1 rounded-lg bg-surface-muted px-2 py-1 text-[11px] text-text-secondary hover:text-foreground transition-colors"
                            >
                              <span>{groupNameOf(slice.groupId)}</span>
                              <span className="font-medium tabular-nums">
                                {formatLKRMinor(slice.signedMinor, { showSign: true })}
                              </span>
                            </Link>
                          ))}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* They Have to Give Me — one net entry per person */}
          <Card padding="md" className="space-y-3">
            <CardHeader className="mb-1">
              <div>
                <CardTitle>They Have to Give Me</CardTitle>
                <CardDescription>Total net amount each person owes you</CardDescription>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-positive-soft text-positive">
                <ArrowDownLeft className="h-4 w-4" />
              </span>
            </CardHeader>

            {byPerson.theyHaveToGiveMeByPerson.length === 0 ? (
              <p className="text-sm text-text-muted py-3">
                No one owes you right now.
              </p>
            ) : (
              <ul className="divide-y divide-border/80">
                {byPerson.theyHaveToGiveMeByPerson.map((person) => {
                  const personName = nameOf(person.personId);
                  const groupLabels = person.groups.map((s) => groupNameOf(s.groupId)).join(", ");
                  const waText = `Hey ${personName}, friendly reminder — ${formatLKRMinor(person.netMinor)} is pending on GroupSplit${groupLabels ? ` (${groupLabels})` : ""}.`;
                  const waUrl = `https://wa.me/?text=${encodeURIComponent(waText)}`;

                  return (
                  <li
                    key={person.personId}
                    className="flex flex-col gap-2 py-3.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {personName}
                        </p>
                        <p className="text-xs text-text-muted truncate">
                          @{usernameOf(person.personId)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <p className="text-base font-semibold tabular-nums text-positive">
                          {formatLKRMinor(person.netMinor)}
                        </p>
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Remind ${personName} on WhatsApp`}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card text-positive transition-colors hover:bg-positive-soft"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                      </div>
                    </div>

                    {person.groups.length >= 1 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {person.groups.map((slice) => (
                          <Link
                            key={slice.groupId}
                            href={isRealGroup(slice.groupId) ? `/groups/${slice.groupId}` : "/hangouts"}
                            className="inline-flex items-center gap-1 rounded-lg bg-surface-muted px-2 py-1 text-[11px] text-text-secondary hover:text-foreground transition-colors"
                          >
                            <span>{groupNameOf(slice.groupId)}</span>
                            <span className="font-medium tabular-nums">
                              {formatLKRMinor(slice.signedMinor, { showSign: true })}
                            </span>
                          </Link>
                        ))}
                      </div>
                    ) : null}
                  </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

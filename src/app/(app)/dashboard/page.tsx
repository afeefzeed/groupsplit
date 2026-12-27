import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BellRing,
  CalendarDays,
  ChevronRight,
  HandCoins,
  Users,
} from "lucide-react";
import {
  CreateGroupSheetButton,
  JoinGroupSheetButton,
} from "@/components/groups/group-dialogs";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { loadUserLedgerSnapshot } from "@/lib/data/live-queries";
import {
  calculatePersonalLoanTotals,
  type LoanRecord,
  type LoanRepaymentRecord,
} from "@/lib/domain/loans";
import { formatLKRMinor } from "@/lib/domain/money";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils/cn";
import { formatSLDate } from "@/lib/utils/date";

export const metadata = {
  title: "Dashboard",
};

export default async function DashboardPage() {
  const [member, supabase] = await Promise.all([
    requireAuthenticatedMember("/login?next=/dashboard"),
    createSupabaseServerClient(),
  ]);
  const [snapshot, loansRes, repaymentsRes] = await Promise.all([
    loadUserLedgerSnapshot(member.id),
    supabase
      .from("personal_loans")
      .select("id, lender_user_id, borrower_user_id, principal_lkr_minor, status"),
    supabase
      .from("loan_repayments")
      .select("id, loan_id, amount_lkr_minor, status"),
  ]);

  const loanRecords: LoanRecord[] = loansRes.error
    ? []
    : (loansRes.data ?? []).map((l) => ({
        id: l.id,
        lenderUserId: l.lender_user_id,
        borrowerUserId: l.borrower_user_id,
        principalMinor: Number(l.principal_lkr_minor),
        status: l.status as LoanRecord["status"],
      }));
  const repaymentRecords: LoanRepaymentRecord[] = repaymentsRes.error
    ? []
    : (repaymentsRes.data ?? []).map((r) => ({
        id: r.id,
        loanId: r.loan_id,
        amountMinor: Number(r.amount_lkr_minor),
        status: r.status as LoanRepaymentRecord["status"],
      }));
  const loanTotals = calculatePersonalLoanTotals(member.id, loanRecords, repaymentRecords);

  const combinedToGiveMinor = snapshot.totalToGiveMinor + loanTotals.borrowedOutstandingMinor;
  const combinedToReceiveMinor = snapshot.totalToReceiveMinor + loanTotals.lentOutstandingMinor;

  const firstName = member.displayName.split(" ")[0] ?? member.displayName;
  const pendingClaimsCount = snapshot.settlements.filter(
    (s) => s.status === "pending" && s.to_user_id === member.id,
  ).length;

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title={`Hi, ${firstName}`}
        description="Track shared bills, hangouts & loans."
      />

      {/* Actionable pending confirmation banner */}
      {pendingClaimsCount > 0 ? (
        <Link
          href="/settlements"
          className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-brand/25 bg-brand-soft/60 px-4 py-3.5 transition-colors hover:bg-brand-soft"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-foreground">
              <BellRing className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">
                {pendingClaimsCount} payment{pendingClaimsCount === 1 ? "" : "s"} waiting to confirm
              </p>
              <p className="text-xs text-text-secondary">
                Tap to review and update balances
              </p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-brand" />
        </Link>
      ) : null}

      {/* Tinted fintech hero balance cards */}
      <section aria-label="Financial summary" className="grid grid-cols-2 gap-3 sm:gap-4">
        <Link href="/balances" className="block group focus-visible:outline-2 rounded-[var(--radius-card)]">
          <div className="h-full rounded-[var(--radius-card)] border border-negative/20 bg-negative-soft/55 p-4 sm:p-5 flex flex-col justify-between gap-3 transition-all group-hover:border-negative/35 group-active:scale-[0.99]">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-semibold text-negative">
                To Give
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-negative/12 text-negative">
                <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="space-y-1">
              <p className="text-[20px] sm:text-3xl font-bold tracking-tight text-foreground tabular-nums">
                {formatLKRMinor(combinedToGiveMinor)}
              </p>
              <p className="text-[11px] text-text-secondary tabular-nums leading-snug">
                Exp {formatLKRMinor(snapshot.totalToGiveMinor, { hideZeroDecimals: true })} · Loan {formatLKRMinor(loanTotals.borrowedOutstandingMinor, { hideZeroDecimals: true })}
              </p>
            </div>
          </div>
        </Link>

        <Link href="/balances" className="block group focus-visible:outline-2 rounded-[var(--radius-card)]">
          <div className="h-full rounded-[var(--radius-card)] border border-positive/20 bg-positive-soft/55 p-4 sm:p-5 flex flex-col justify-between gap-3 transition-all group-hover:border-positive/35 group-active:scale-[0.99]">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-semibold text-positive">
                To Receive
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-positive/12 text-positive">
                <ArrowDownLeft className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="space-y-1">
              <p className="text-[20px] sm:text-3xl font-bold tracking-tight text-foreground tabular-nums">
                {formatLKRMinor(combinedToReceiveMinor)}
              </p>
              <p className="text-[11px] text-text-secondary tabular-nums leading-snug">
                Exp {formatLKRMinor(snapshot.totalToReceiveMinor, { hideZeroDecimals: true })} · Loan {formatLKRMinor(loanTotals.lentOutstandingMinor, { hideZeroDecimals: true })}
              </p>
            </div>
          </div>
        </Link>
      </section>

      {/* Clean quick actions bar */}
      <section aria-label="Quick actions" className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <CreateGroupSheetButton fullWidth />
        <JoinGroupSheetButton fullWidth />
        <Link
          href="/hangouts"
          className={buttonClasses({ variant: "outline", fullWidth: true })}
        >
          <CalendarDays className="h-4 w-4 text-brand" />
          Hangouts
        </Link>
        <Link
          href="/loans"
          className={buttonClasses({ variant: "outline", fullWidth: true })}
        >
          <HandCoins className="h-4 w-4 text-brand" />
          Loans
        </Link>
      </section>

      {/* Bento body */}
      {snapshot.groups.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No groups yet"
          description="Create your first group to start tracking hangouts and shared LKR expenses, or join a friend's group using an invitation code."
          action={
            <div className="flex w-full flex-col sm:flex-row gap-2.5 justify-center">
              <CreateGroupSheetButton />
              <JoinGroupSheetButton />
            </div>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          <div className="space-y-5 lg:col-span-7">
            <Card padding="md">
              <CardHeader>
                <div>
                  <CardTitle>My groups</CardTitle>
                  <CardDescription>Live balances by group</CardDescription>
                </div>
                <Link
                  href="/groups"
                  className="inline-flex min-h-11 items-center gap-1 -mr-2 px-2 text-xs font-medium text-brand hover:underline"
                >
                  View all <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </CardHeader>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {snapshot.groups.slice(0, 4).map((group) => (
                  <Link
                    key={group.id}
                    href={`/groups/${group.id}`}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-background/60 p-3.5 transition-colors hover:border-border-strong hover:bg-surface-muted/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {group.name}
                        </p>
                        <p className="text-xs text-text-muted">
                          {group.category} · {group.memberCount} member{group.memberCount === 1 ? "" : "s"}
                        </p>
                      </div>
                      <Badge variant={group.role === "admin" ? "brand" : "neutral"}>
                        {group.role}
                      </Badge>
                    </div>
                    <p
                      className={cn(
                        "text-sm font-semibold tabular-nums pt-2 border-t border-border/70",
                        group.netMinor > 0
                          ? "text-positive"
                          : group.netMinor < 0
                            ? "text-negative"
                            : "text-text-muted",
                      )}
                    >
                      {formatLKRMinor(group.netMinor, { showSign: group.netMinor !== 0 })}
                    </p>
                  </Link>
                ))}
              </div>
            </Card>

            <Card padding="md">
              <CardHeader>
                <div>
                  <CardTitle>Recent hangouts</CardTitle>
                  <CardDescription>Outings and shared trips</CardDescription>
                </div>
                <Link
                  href="/hangouts"
                  className="inline-flex min-h-11 items-center gap-1 -mr-2 px-2 text-xs font-medium text-brand hover:underline"
                >
                  View all <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </CardHeader>

              {snapshot.hangouts.length === 0 ? (
                <p className="text-sm text-text-muted py-4">
                  No hangouts created yet. Start one to split outing expenses.
                </p>
              ) : (
                <div className="divide-y divide-border/80">
                  {snapshot.hangouts.slice(0, 4).map((h) => (
                    <Link
                      key={h.id}
                      href={`/hangouts/${h.id}`}
                      className="flex items-center justify-between gap-3 py-3 rounded-lg hover:bg-surface-muted/50 px-1.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {h.title}
                        </p>
                        <p className="text-xs text-text-muted truncate">
                          {h.group_name} · {h.occurred_on} · {h.participantCount} people
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                        {formatLKRMinor(h.totalMinor)}
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <Card padding="md" className="lg:col-span-5">
            <CardHeader>
              <div>
                <CardTitle>Recent activity</CardTitle>
                <CardDescription>Audit log across your groups</CardDescription>
              </div>
            </CardHeader>

            {snapshot.activities.length === 0 ? (
              <p className="text-sm text-text-muted py-4">
                Activity will appear here as expenses, hangouts, and payments are recorded.
              </p>
            ) : (
              <ul className="divide-y divide-border/80">
                {snapshot.activities.slice(0, 8).map((a) => (
                  <li key={a.id} className="py-3 space-y-0.5">
                    <p className="text-sm font-medium text-foreground capitalize">
                      {a.action.replaceAll("_", " ")}
                    </p>
                    <p className="text-xs text-text-muted">
                      {a.group_name} · {formatSLDate(a.created_at)}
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

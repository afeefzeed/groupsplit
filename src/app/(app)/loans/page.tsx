import Link from "next/link";
import { AlertCircle, ArrowDownLeft, ArrowUpRight, HandCoins } from "lucide-react";
import {
  CreateLoanSheetButton,
  type LoanFriendOption,
} from "@/components/loans/create-loan-sheet";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import {
  calculateLoanBalance,
  calculatePersonalLoanTotals,
  type LoanRecord,
  type LoanRepaymentRecord,
} from "@/lib/domain/loans";
import { formatLKRMinor } from "@/lib/domain/money";
import type { FriendListItem } from "@/lib/friends/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Personal Loans",
};

function loanStatusVariant(status: string): "positive" | "brand" | "warning" | "negative" | "neutral" {
  switch (status) {
    case "acknowledged":
      return "brand";
    case "repaid":
      return "positive";
    case "pending_acknowledgement":
      return "warning";
    case "disputed":
      return "negative";
    default:
      return "neutral";
  }
}

export default async function LoansPage({
  searchParams,
}: {
  searchParams: Promise<{ friend?: string }>;
}) {
  const [member, supabase, params] = await Promise.all([
    requireAuthenticatedMember("/login?next=/loans"),
    createSupabaseServerClient(),
    searchParams,
  ]);

  const [friendsRes, loansRes, repaymentsRes] = await Promise.all([
    supabase.rpc("get_my_friendships"),
    supabase
      .from("personal_loans")
      .select("id, lender_user_id, borrower_user_id, created_by, principal_lkr_minor, description, loan_date, status, updated_at")
      .order("updated_at", { ascending: false }),
    supabase
      .from("loan_repayments")
      .select("id, loan_id, amount_lkr_minor, status"),
  ]);

  const migrationPending =
    loansRes.error?.code === "42P01" ||
    loansRes.error?.message?.toLowerCase().includes("does not exist");

  const acceptedFriends = ((friendsRes.data ?? []) as FriendListItem[])
    .filter((f) => f.status === "accepted")
    .map<LoanFriendOption>((f) => ({
      id: f.friend_user_id,
      displayName: f.display_name,
      username: f.username,
    }));

  const friendNameMap = new Map(acceptedFriends.map((f) => [f.id, f.displayName]));
  const defaultFriendId = params.friend
    ? acceptedFriends.find((f) => f.username.toLowerCase() === params.friend?.toLowerCase())?.id
    : undefined;

  const rawLoans = migrationPending ? [] : (loansRes.data ?? []);
  const rawRepayments = migrationPending ? [] : (repaymentsRes.data ?? []);

  // Preserve counterparty display names even if a friendship was later removed
  const missingProfileIds = [
    ...new Set(
      rawLoans
        .map((l) => (l.lender_user_id === member.id ? l.borrower_user_id : l.lender_user_id))
        .filter((uid) => !friendNameMap.has(uid)),
    ),
  ];
  if (missingProfileIds.length > 0) {
    const { data: extraProfiles } = await supabase
      .from("profiles")
      .select("id, display_name")
      .in("id", missingProfileIds);
    for (const p of extraProfiles ?? []) {
      friendNameMap.set(p.id, p.display_name);
    }
  }

  const loanRecords: LoanRecord[] = rawLoans.map((l) => ({
    id: l.id,
    lenderUserId: l.lender_user_id,
    borrowerUserId: l.borrower_user_id,
    principalMinor: Number(l.principal_lkr_minor),
    status: l.status as LoanRecord["status"],
  }));
  const repaymentRecords: LoanRepaymentRecord[] = rawRepayments.map((r) => ({
    id: r.id,
    loanId: r.loan_id,
    amountMinor: Number(r.amount_lkr_minor),
    status: r.status as LoanRepaymentRecord["status"],
  }));

  const totals = calculatePersonalLoanTotals(member.id, loanRecords, repaymentRecords);
  const lentLoans = rawLoans.filter((l) => l.lender_user_id === member.id);
  const borrowedLoans = rawLoans.filter((l) => l.borrower_user_id === member.id);

  const renderLoanCard = (loan: (typeof rawLoans)[number], isLent: boolean) => {
    const rec: LoanRecord = {
      id: loan.id,
      lenderUserId: loan.lender_user_id,
      borrowerUserId: loan.borrower_user_id,
      principalMinor: Number(loan.principal_lkr_minor),
      status: loan.status as LoanRecord["status"],
    };
    const b = calculateLoanBalance(rec, repaymentRecords);
    const otherId = isLent ? loan.borrower_user_id : loan.lender_user_id;
    const otherName = friendNameMap.get(otherId) ?? "Friend";

    return (
      <Link key={loan.id} href={`/loans/${loan.id}`} className="block">
        <div className="rounded-xl border border-border bg-card p-3.5 transition-colors hover:border-border-strong space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">{otherName}</p>
              <p className="truncate text-xs text-text-muted">{loan.description}</p>
            </div>
            <Badge variant={loanStatusVariant(loan.status)}>
              {loan.status.replaceAll("_", " ")}
            </Badge>
          </div>
          <div className="grid grid-cols-1 gap-1.5 border-t border-border/60 pt-2 text-xs sm:grid-cols-3 sm:gap-2 sm:text-[11px]">
            <div className="flex items-center justify-between sm:block">
              <p className="text-text-muted">Original</p>
              <p className="font-semibold tabular-nums text-foreground">
                {formatLKRMinor(b.principalMinor)}
              </p>
            </div>
            <div className="flex items-center justify-between sm:block">
              <p className="text-text-muted">Repaid</p>
              <p className="font-semibold tabular-nums text-positive">
                {formatLKRMinor(b.confirmedRepaidMinor)}
              </p>
            </div>
            <div className="flex items-center justify-between sm:block">
              <p className="text-text-muted">Outstanding</p>
              <p className={`font-semibold tabular-nums ${isLent ? "text-positive" : "text-negative"}`}>
                {formatLKRMinor(b.outstandingMinor)}
              </p>
            </div>
          </div>
        </div>
      </Link>
    );
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Personal Loans"
        description="Track money lent to and borrowed from accepted friends — kept separate from shared expenses."
        actions={
          <CreateLoanSheetButton
            friends={acceptedFriends}
            defaultFriendId={defaultFriendId}
            label="+ Loan"
          />
        }
      />

      {migrationPending ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-2xl border border-warning/30 bg-warning-soft p-4 text-xs text-warning"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            The Personal Loans migration (
            <code className="font-mono">0007_personal_loans.sql</code>) is ready
            locally and has not been applied to Supabase yet.
          </p>
        </div>
      ) : null}

      {rawLoans.length === 0 ? (
        <EmptyState
          icon={<HandCoins className="h-6 w-6" />}
          title="No personal loans yet"
          description="Record money you lent to or borrowed from an accepted friend. Only acknowledged loans count toward balances."
          action={
            acceptedFriends.length > 0 ? (
              <CreateLoanSheetButton
                friends={acceptedFriends}
                defaultFriendId={defaultFriendId}
                label="+ Loan"
              />
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
          {/* MONEY I LENT */}
          <Card padding="md" className="space-y-4">
            <CardHeader className="mb-0">
              <div>
                <CardTitle>Money I Lent</CardTitle>
                <CardDescription>
                  {totals.lentActiveCount} active · {totals.lentPendingAckCount} awaiting acknowledgement
                </CardDescription>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-positive-soft text-positive">
                <ArrowDownLeft className="h-4 w-4" />
              </span>
            </CardHeader>

            <div className="grid grid-cols-1 gap-1.5 rounded-xl bg-surface-muted/50 p-3 text-xs sm:grid-cols-3 sm:gap-2">
              <div className="flex items-center justify-between sm:block">
                <p className="text-text-muted">Lent</p>
                <p className="font-semibold tabular-nums text-foreground">
                  {formatLKRMinor(totals.lentPrincipalMinor)}
                </p>
              </div>
              <div className="flex items-center justify-between sm:block">
                <p className="text-text-muted">Repaid</p>
                <p className="font-semibold tabular-nums text-positive">
                  {formatLKRMinor(totals.lentRepaidMinor)}
                </p>
              </div>
              <div className="flex items-center justify-between sm:block">
                <p className="text-text-muted">Outstanding</p>
                <p className="font-semibold tabular-nums text-positive">
                  {formatLKRMinor(totals.lentOutstandingMinor)}
                </p>
              </div>
            </div>

            {lentLoans.length === 0 ? (
              <p className="text-sm text-text-muted py-2">No loans lent yet.</p>
            ) : (
              <div className="space-y-2.5">
                {lentLoans.map((l) => renderLoanCard(l, true))}
              </div>
            )}
          </Card>

          {/* MONEY I BORROWED */}
          <Card padding="md" className="space-y-4">
            <CardHeader className="mb-0">
              <div>
                <CardTitle>Money I Borrowed</CardTitle>
                <CardDescription>
                  {totals.borrowedActiveCount} active · {totals.borrowedPendingAckCount} awaiting acknowledgement
                </CardDescription>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-negative-soft text-negative">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </CardHeader>

            <div className="grid grid-cols-1 gap-1.5 rounded-xl bg-surface-muted/50 p-3 text-xs sm:grid-cols-3 sm:gap-2">
              <div className="flex items-center justify-between sm:block">
                <p className="text-text-muted">Borrowed</p>
                <p className="font-semibold tabular-nums text-foreground">
                  {formatLKRMinor(totals.borrowedPrincipalMinor)}
                </p>
              </div>
              <div className="flex items-center justify-between sm:block">
                <p className="text-text-muted">Repaid</p>
                <p className="font-semibold tabular-nums text-positive">
                  {formatLKRMinor(totals.borrowedRepaidMinor)}
                </p>
              </div>
              <div className="flex items-center justify-between sm:block">
                <p className="text-text-muted">Outstanding</p>
                <p className="font-semibold tabular-nums text-negative">
                  {formatLKRMinor(totals.borrowedOutstandingMinor)}
                </p>
              </div>
            </div>

            {borrowedLoans.length === 0 ? (
              <p className="text-sm text-text-muted py-2">No loans borrowed yet.</p>
            ) : (
              <div className="space-y-2.5">
                {borrowedLoans.map((l) => renderLoanCard(l, false))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

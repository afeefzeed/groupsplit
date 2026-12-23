import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  CalendarPlus,
  HandCoins,
  Scale,
  Users,
} from "lucide-react";
import {
  IncomingRequestActions,
  OutgoingRequestActions,
  RemoveFriendButton,
} from "@/components/friends/friend-request-actions";
import { CreateLoanSheetButton } from "@/components/loans/create-loan-sheet";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { normalizeUsername } from "@/lib/auth/validation";
import { loadUserLedgerSnapshot } from "@/lib/data/live-queries";
import { aggregateBalancesByPerson } from "@/lib/domain/balances";
import {
  calculatePersonalLoanTotals,
  type LoanRecord,
  type LoanRepaymentRecord,
} from "@/lib/domain/loans";
import { formatLKRMinor } from "@/lib/domain/money";
import type { FriendListItem } from "@/lib/friends/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatSLDateTime } from "@/lib/utils/date";

export const metadata = {
  title: "Friend Profile",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "GS";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

export default async function FriendProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username: rawUsername } = await params;
  const targetUsername = normalizeUsername(decodeURIComponent(rawUsername));

  // Strict server-side username validation prevents injection / malformed lookups
  if (
    targetUsername.length < 3 ||
    targetUsername.length > 24 ||
    !/^[a-z0-9._-]+$/.test(targetUsername)
  ) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();

  // Run auth check, friendships lookup, and RLS-scoped loans queries in PARALLEL
  // (eliminates 2 sequential Supabase network round-trips on every tap).
  const [member, friendshipsRes, loansRes, repaymentsRes] = await Promise.all([
    requireAuthenticatedMember(`/login?next=${encodeURIComponent(`/friends/${targetUsername}`)}`),
    supabase.rpc("get_my_friendships"),
    supabase
      .from("personal_loans")
      .select("id, lender_user_id, borrower_user_id, principal_lkr_minor, status"),
    supabase
      .from("loan_repayments")
      .select("id, loan_id, amount_lkr_minor, status"),
  ]);

  // Prevent viewing own username via friend profile route
  if (targetUsername === member.username.toLowerCase()) {
    notFound();
  }

  const { data: friendshipRows, error: rpcError } = friendshipsRes;
  const migrationPending =
    rpcError?.code === "PGRST202" ||
    rpcError?.message?.toLowerCase().includes("could not find the function");

  if (migrationPending) {
    return (
      <div className="space-y-5 max-w-3xl">
        <PageHeader
          title={`@${targetUsername}`}
          description="Friend profiles become available once the Friends database migration is applied."
        />
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="Migration pending"
          description="Apply 0005_friends_system.sql to Supabase to unlock friend profiles and shared summaries."
          action={
            <Link href="/friends" className={buttonClasses({ variant: "soft" })}>
              <ArrowLeft className="h-4 w-4" />
              Back to Friends
            </Link>
          }
        />
      </div>
    );
  }

  const allFriendships = (friendshipRows ?? []) as FriendListItem[];
  const relation = allFriendships.find(
    (f) => f.username.toLowerCase() === targetUsername,
  );

  if (!relation) {
    notFound();
  }

  const isAccepted = relation.status === "accepted";

  // Load caller's own RLS-scoped ledger snapshot (request-cached)
  const snapshot = await loadUserLedgerSnapshot(member.id);

  const byPerson = aggregateBalancesByPerson(member.id, snapshot.debts);

  const oweEntry = byPerson.iHaveToGiveByPerson.find(
    (p) => p.personId === relation.friend_user_id,
  );
  const owedEntry = byPerson.theyHaveToGiveMeByPerson.find(
    (p) => p.personId === relation.friend_user_id,
  );

  const sharedExpenseSignedMinor = oweEntry?.netMinor ?? owedEntry?.netMinor ?? 0;
  const sharedSlices = oweEntry?.groups ?? owedEntry?.groups ?? [];

  const loanRecords: LoanRecord[] = loansRes.error
    ? []
    : (loansRes.data ?? [])
        .filter(
          (l) =>
            (l.lender_user_id === member.id && l.borrower_user_id === relation.friend_user_id) ||
            (l.lender_user_id === relation.friend_user_id && l.borrower_user_id === member.id),
        )
        .map((l) => ({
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
  const loanTotals = calculatePersonalLoanTotals(
    member.id,
    loanRecords,
    repaymentRecords,
  );
  const loanSignedMinor =
    loanTotals.lentOutstandingMinor - loanTotals.borrowedOutstandingMinor;
  const totalNetMinor = sharedExpenseSignedMinor + loanSignedMinor;

  const sharedSettlements = snapshot.settlements
    .filter(
      (s) =>
        (s.from_user_id === member.id && s.to_user_id === relation.friend_user_id) ||
        (s.to_user_id === member.id && s.from_user_id === relation.friend_user_id),
    )
    .slice(0, 10);

  return (
    <div className="space-y-5 sm:space-y-6 max-w-4xl">
      <div className="flex items-center">
        <Link
          href="/friends"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-text-secondary hover:bg-surface-muted hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Friends
        </Link>
      </div>

      {/* Friend identity header card */}
      <Card variant="elevated" padding="lg" className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-lg font-semibold text-brand-soft-foreground">
              {getInitials(relation.display_name)}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  {relation.display_name}
                </h1>
                <Badge variant={isAccepted ? "positive" : "brand"}>
                  {isAccepted
                    ? "Friends"
                    : relation.is_incoming
                      ? "Incoming request"
                      : "Request sent"}
                </Badge>
              </div>
              <p className="truncate text-sm text-text-muted">@{relation.username}</p>
            </div>
          </div>

          <div className="shrink-0">
            {isAccepted ? (
              <RemoveFriendButton
                friendshipId={relation.friendship_id}
                displayName={relation.display_name}
              />
            ) : relation.is_incoming ? (
              <IncomingRequestActions friendshipId={relation.friendship_id} />
            ) : (
              <OutgoingRequestActions friendshipId={relation.friendship_id} />
            )}
          </div>
        </div>

        {/* Quick actions — only enabled for accepted friends */}
        {isAccepted ? (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 pt-1">
            <Link
              href={`/hangouts?mode=friends&friend=${encodeURIComponent(relation.username)}`}
              className={buttonClasses({ variant: "primary", size: "md", fullWidth: true })}
            >
              <CalendarPlus className="h-4 w-4" />
              Create Hangout
            </Link>
            <CreateLoanSheetButton
              friends={[
                {
                  id: relation.friend_user_id,
                  displayName: relation.display_name,
                  username: relation.username,
                },
              ]}
              defaultFriendId={relation.friend_user_id}
              label="+ Loan"
              variant="soft"
              fullWidth
            />
            <Link
              href="/balances"
              className={buttonClasses({ variant: "outline", size: "md", fullWidth: true })}
            >
              <Scale className="h-4 w-4" />
              Shared Expenses
            </Link>
            <Link
              href="/loans"
              className={buttonClasses({ variant: "outline", size: "md", fullWidth: true })}
            >
              <HandCoins className="h-4 w-4" />
              View Loans
            </Link>
          </div>
        ) : (
          <p className="rounded-xl bg-surface-muted/60 px-3.5 py-2.5 text-xs text-text-secondary">
            Friends-only hangouts and personal loans unlock once this friend request is accepted.
          </p>
        )}
      </Card>

      {/* Separate balance breakdown: Shared Expenses vs Personal Loans vs Total */}
      <section aria-label="Balances with friend" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card padding="md" className="space-y-1.5">
          <p className="text-xs font-medium text-text-muted">Shared expenses</p>
          <p
            className={`text-2xl font-semibold tabular-nums ${
              sharedExpenseSignedMinor > 0
                ? "text-positive"
                : sharedExpenseSignedMinor < 0
                  ? "text-negative"
                  : "text-foreground"
            }`}
          >
            {formatLKRMinor(Math.abs(sharedExpenseSignedMinor))}
          </p>
          <p className="text-[11px] text-text-muted">
            {sharedExpenseSignedMinor > 0
              ? `${relation.display_name} owes you`
              : sharedExpenseSignedMinor < 0
                ? `You owe ${relation.display_name}`
                : "All settled"}
          </p>
        </Card>

        <Card padding="md" className="space-y-1.5">
          <p className="text-xs font-medium text-text-muted">Personal loans</p>
          <p
            className={`text-2xl font-semibold tabular-nums ${
              loanSignedMinor > 0
                ? "text-positive"
                : loanSignedMinor < 0
                  ? "text-negative"
                  : "text-foreground"
            }`}
          >
            {formatLKRMinor(Math.abs(loanSignedMinor))}
          </p>
          <p className="text-[11px] text-text-muted">
            {loanSignedMinor > 0
              ? `Lent: ${formatLKRMinor(loanTotals.lentOutstandingMinor)} outstanding`
              : loanSignedMinor < 0
                ? `Borrowed: ${formatLKRMinor(loanTotals.borrowedOutstandingMinor)} outstanding`
                : "No confirmed loan balance"}
          </p>
        </Card>

        <Card padding="md" className="space-y-1.5 border-brand/25">
          <p className="text-xs font-medium text-text-muted">Total net balance</p>
          <div className="flex items-center justify-between gap-2">
            <p
              className={`text-2xl font-semibold tabular-nums ${
                totalNetMinor > 0
                  ? "text-positive"
                  : totalNetMinor < 0
                    ? "text-negative"
                    : "text-foreground"
              }`}
            >
              {formatLKRMinor(Math.abs(totalNetMinor))}
            </p>
            {totalNetMinor > 0 ? (
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-positive-soft text-positive">
                <ArrowDownLeft className="h-4 w-4" />
              </span>
            ) : totalNetMinor < 0 ? (
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-negative-soft text-negative">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            ) : null}
          </div>
          <p className="text-[11px] text-text-muted">
            {totalNetMinor > 0
              ? "Owed to you overall"
              : totalNetMinor < 0
                ? "You owe overall"
                : "Settled across everything"}
          </p>
        </Card>
      </section>

      {/* Group-level shared expense breakdown */}
      {sharedSlices.length > 0 ? (
        <Card padding="md" className="space-y-3">
          <CardHeader className="mb-1">
            <div>
              <CardTitle>Shared group balances</CardTitle>
              <CardDescription>
                Exact net balance per shared group
              </CardDescription>
            </div>
          </CardHeader>
          <ul className="divide-y divide-border/80">
            {sharedSlices.map((slice) => {
              const gName = snapshot.groupNameMap.get(slice.groupId) ?? "Group";
              return (
                <li key={slice.groupId} className="py-3">
                  <Link
                    href={`/groups/${slice.groupId}`}
                    className="flex items-center justify-between gap-3 rounded-xl px-2 py-1.5 -mx-2 hover:bg-surface-muted transition-colors"
                  >
                    <span className="text-sm font-medium text-foreground truncate">
                      {gName}
                    </span>
                    <span
                      className={`text-sm font-semibold tabular-nums shrink-0 ${
                        slice.signedMinor > 0
                          ? "text-positive"
                          : slice.signedMinor < 0
                            ? "text-negative"
                            : "text-text-muted"
                      }`}
                    >
                      {formatLKRMinor(slice.signedMinor, { showSign: slice.signedMinor !== 0 })}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {/* Recent shared settlement history (authorised caller scope only) */}
      <Card padding="md" className="space-y-3">
        <CardHeader className="mb-1">
          <div>
            <CardTitle>Recent shared settlements</CardTitle>
            <CardDescription>
              Confirmed and pending payments between you and @{relation.username}
            </CardDescription>
          </div>
        </CardHeader>

        {sharedSettlements.length === 0 ? (
          <p className="text-sm text-text-muted py-2">
            No shared payment history recorded yet.
          </p>
        ) : (
          <ul className="divide-y divide-border/80">
            {sharedSettlements.map((s) => {
              const iPaid = s.from_user_id === member.id;
              return (
                <li
                  key={s.id}
                  className="flex flex-col gap-1.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {iPaid ? `You paid ${relation.display_name}` : `${relation.display_name} paid you`}
                    </p>
                    <p className="text-xs text-text-muted">
                      {s.group_name} · {formatSLDateTime(s.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <Badge
                      variant={
                        s.status === "confirmed"
                          ? "positive"
                          : s.status === "pending"
                            ? "brand"
                            : "neutral"
                      }
                    >
                      {s.status}
                    </Badge>
                    <span className="text-sm font-semibold tabular-nums text-foreground">
                      {formatLKRMinor(s.amount_lkr_minor)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays } from "lucide-react";
import { z } from "zod";
import {
  CancelPendingLoanButton,
  CancelRepaymentButton,
  LoanAcknowledgementActions,
  RepaymentResponseActions,
} from "@/components/loans/loan-actions";
import { RecordRepaymentSheetButton } from "@/components/loans/record-repayment-sheet";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import {
  calculateLoanBalance,
  type LoanRecord,
  type LoanRepaymentRecord,
} from "@/lib/domain/loans";
import { formatLKRMinor } from "@/lib/domain/money";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatSLDateTime } from "@/lib/utils/date";

export const metadata = {
  title: "Loan Details",
};

export default async function LoanDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();

  const [member, supabase] = await Promise.all([
    requireAuthenticatedMember(`/login?next=/loans/${id}`),
    createSupabaseServerClient(),
  ]);

  const { data: loan } = await supabase
    .from("personal_loans")
    .select(
      "id, lender_user_id, borrower_user_id, created_by, principal_lkr_minor, description, notes, loan_date, status, acknowledged_at, disputed_reason, created_at",
    )
    .eq("id", id)
    .maybeSingle();

  if (!loan) notFound();

  const [profilesRes, repaymentsRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, username")
      .in("id", [loan.lender_user_id, loan.borrower_user_id]),
    supabase
      .from("loan_repayments")
      .select("id, loan_id, borrower_user_id, lender_user_id, amount_lkr_minor, status, reference_note, created_at")
      .eq("loan_id", id)
      .order("created_at", { ascending: false }),
  ]);

  const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
  const lenderName = profileMap.get(loan.lender_user_id)?.display_name ?? "Lender";
  const borrowerName = profileMap.get(loan.borrower_user_id)?.display_name ?? "Borrower";
  const isLender = member.id === loan.lender_user_id;
  const isBorrower = member.id === loan.borrower_user_id;
  const needsMyAcknowledgement =
    loan.status === "pending_acknowledgement" && loan.created_by !== member.id;

  const repayments = repaymentsRes.data ?? [];
  const rec: LoanRecord = {
    id: loan.id,
    lenderUserId: loan.lender_user_id,
    borrowerUserId: loan.borrower_user_id,
    principalMinor: Number(loan.principal_lkr_minor),
    status: loan.status as LoanRecord["status"],
  };
  const repaymentRecords: LoanRepaymentRecord[] = repayments.map((r) => ({
    id: r.id,
    loanId: r.loan_id,
    amountMinor: Number(r.amount_lkr_minor),
    status: r.status as LoanRepaymentRecord["status"],
  }));

  const balance = calculateLoanBalance(rec, repaymentRecords);

  return (
    <div className="space-y-5 sm:space-y-6 max-w-3xl">
      <Link
        href="/loans"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        All loans
      </Link>

      <PageHeader
        title={loan.description}
        description={`Lender: ${lenderName} · Borrower: ${borrowerName}`}
        badge={
          <Badge
            variant={
              loan.status === "repaid"
                ? "positive"
                : loan.status === "acknowledged"
                  ? "brand"
                  : loan.status === "disputed"
                    ? "negative"
                    : "warning"
            }
          >
            {loan.status.replaceAll("_", " ")}
          </Badge>
        }
        actions={
          isBorrower && loan.status === "acknowledged" ? (
            <RecordRepaymentSheetButton
              loanId={loan.id}
              availableMinor={balance.availableToClaimMinor}
              pendingReservedMinor={balance.pendingRepaidMinor}
            />
          ) : loan.status === "pending_acknowledgement" && loan.created_by === member.id ? (
            <CancelPendingLoanButton loanId={loan.id} />
          ) : null
        }
      />

      {needsMyAcknowledgement ? (
        <Card padding="md" className="space-y-3 border-warning/35 bg-warning-soft/40">
          <p className="text-sm font-medium text-foreground">
            Please review this loan recorded by your friend. Only acknowledged loans
            count toward confirmed balances.
          </p>
          <LoanAcknowledgementActions loanId={loan.id} />
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card padding="md">
          <p className="text-xs font-medium text-text-muted">Original amount</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {formatLKRMinor(balance.principalMinor)}
          </p>
        </Card>
        <Card padding="md">
          <p className="text-xs font-medium text-text-muted">Confirmed repaid</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-positive">
            {formatLKRMinor(balance.confirmedRepaidMinor)}
          </p>
        </Card>
        <Card padding="md" className="border-brand/25">
          <p className="text-xs font-medium text-text-muted">Outstanding</p>
          <p
            className={`mt-1 text-2xl font-semibold tabular-nums ${
              balance.outstandingMinor === 0
                ? "text-foreground"
                : isLender
                  ? "text-positive"
                  : "text-negative"
            }`}
          >
            {formatLKRMinor(balance.outstandingMinor)}
          </p>
          {balance.pendingRepaidMinor > 0 ? (
            <p className="mt-0.5 text-[11px] text-text-muted">
              {formatLKRMinor(balance.pendingRepaidMinor)} reserved pending
            </p>
          ) : null}
        </Card>
      </div>

      <Card padding="md" className="space-y-2 text-xs text-text-secondary">
        <p className="inline-flex items-center gap-1.5 font-medium text-foreground">
          <CalendarDays className="h-3.5 w-3.5" />
          Loan date: {loan.loan_date}
        </p>
        {loan.notes ? <p>{loan.notes}</p> : null}
        {loan.disputed_reason ? (
          <p className="text-negative">Dispute reason: {loan.disputed_reason}</p>
        ) : null}
      </Card>

      <Card padding="md" className="space-y-3">
        <CardHeader className="mb-1">
          <div>
            <CardTitle>Repayment history ({repayments.length})</CardTitle>
            <CardDescription>
              Only lender-confirmed repayments reduce the outstanding balance.
            </CardDescription>
          </div>
        </CardHeader>

        {repayments.length === 0 ? (
          <p className="text-sm text-text-muted py-3">
            No repayments recorded yet.
          </p>
        ) : (
          <ul className="divide-y divide-border/80">
            {repayments.map((r) => (
              <li
                key={r.id}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold tabular-nums text-foreground">
                    {formatLKRMinor(Number(r.amount_lkr_minor))}
                  </p>
                  <p className="text-xs text-text-muted">
                    {formatSLDateTime(r.created_at)}
                    {r.reference_note ? ` · ${r.reference_note}` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Badge
                    variant={
                      r.status === "confirmed"
                        ? "positive"
                        : r.status === "pending"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {r.status}
                  </Badge>

                  {r.status === "pending" && isLender ? (
                    <RepaymentResponseActions repaymentId={r.id} loanId={loan.id} />
                  ) : null}
                  {r.status === "pending" && isBorrower ? (
                    <CancelRepaymentButton repaymentId={r.id} loanId={loan.id} />
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

/**
 * Exact integer minor-unit calculations for Personal Loans & Repayments.
 *
 * Strictly isolated from shared expense balances so transactions are NEVER
 * double-counted.
 *
 * Rules:
 * - Only `acknowledged` and `repaid` loans count as confirmed obligations.
 * - `pending_acknowledgement`, `disputed`, and `cancelled` NEVER inflate balances.
 * - Only `confirmed` repayments reduce the confirmed outstanding balance.
 * - `pending` repayments RESERVE available capacity so concurrent requests
 *   can never collectively exceed remaining principal.
 */

export type LoanStatus =
  | "pending_acknowledgement"
  | "acknowledged"
  | "disputed"
  | "repaid"
  | "cancelled";

export type RepaymentStatus = "pending" | "confirmed" | "rejected" | "cancelled";

export interface LoanRecord {
  id: string;
  lenderUserId: string;
  borrowerUserId: string;
  principalMinor: number;
  status: LoanStatus;
}

export interface LoanRepaymentRecord {
  id: string;
  loanId: string;
  amountMinor: number;
  status: RepaymentStatus;
}

export interface LoanBalanceBreakdown {
  loanId: string;
  principalMinor: number;
  confirmedRepaidMinor: number;
  pendingRepaidMinor: number;
  /** Remaining confirmed obligation (only confirmed repayments subtracted). */
  outstandingMinor: number;
  /** Capacity left for NEW pending repayment claims (reserves pending claims). */
  availableToClaimMinor: number;
  countsTowardTotals: boolean;
}

export function calculateLoanBalance(
  loan: LoanRecord,
  repayments: readonly LoanRepaymentRecord[],
): LoanBalanceBreakdown {
  let confirmedRepaidMinor = 0;
  let pendingRepaidMinor = 0;

  for (const rep of repayments) {
    if (rep.loanId !== loan.id) continue;
    if (rep.status === "confirmed") {
      confirmedRepaidMinor += rep.amountMinor;
    } else if (rep.status === "pending") {
      pendingRepaidMinor += rep.amountMinor;
    }
  }

  const countsTowardTotals =
    loan.status === "acknowledged" || loan.status === "repaid";

  const outstandingMinor = countsTowardTotals
    ? Math.max(0, loan.principalMinor - confirmedRepaidMinor)
    : 0;

  const availableToClaimMinor =
    loan.status === "acknowledged"
      ? Math.max(0, loan.principalMinor - confirmedRepaidMinor - pendingRepaidMinor)
      : 0;

  return {
    loanId: loan.id,
    principalMinor: loan.principalMinor,
    confirmedRepaidMinor,
    pendingRepaidMinor,
    outstandingMinor,
    availableToClaimMinor,
    countsTowardTotals,
  };
}

export interface PersonalLoanTotals {
  lentPrincipalMinor: number;
  lentRepaidMinor: number;
  lentOutstandingMinor: number;
  lentPendingAckCount: number;
  lentActiveCount: number;

  borrowedPrincipalMinor: number;
  borrowedRepaidMinor: number;
  borrowedOutstandingMinor: number;
  borrowedPendingAckCount: number;
  borrowedActiveCount: number;
}

export function calculatePersonalLoanTotals(
  currentUserId: string,
  loans: readonly LoanRecord[],
  repayments: readonly LoanRepaymentRecord[],
): PersonalLoanTotals {
  const totals: PersonalLoanTotals = {
    lentPrincipalMinor: 0,
    lentRepaidMinor: 0,
    lentOutstandingMinor: 0,
    lentPendingAckCount: 0,
    lentActiveCount: 0,
    borrowedPrincipalMinor: 0,
    borrowedRepaidMinor: 0,
    borrowedOutstandingMinor: 0,
    borrowedPendingAckCount: 0,
    borrowedActiveCount: 0,
  };

  for (const loan of loans) {
    const isLender = loan.lenderUserId === currentUserId;
    const isBorrower = loan.borrowerUserId === currentUserId;
    if (!isLender && !isBorrower) continue;

    const b = calculateLoanBalance(loan, repayments);

    if (isLender) {
      if (loan.status === "pending_acknowledgement") totals.lentPendingAckCount += 1;
      if (loan.status === "acknowledged") totals.lentActiveCount += 1;
      if (b.countsTowardTotals) {
        totals.lentPrincipalMinor += loan.principalMinor;
        totals.lentRepaidMinor += b.confirmedRepaidMinor;
        totals.lentOutstandingMinor += b.outstandingMinor;
      }
    } else if (isBorrower) {
      if (loan.status === "pending_acknowledgement") totals.borrowedPendingAckCount += 1;
      if (loan.status === "acknowledged") totals.borrowedActiveCount += 1;
      if (b.countsTowardTotals) {
        totals.borrowedPrincipalMinor += loan.principalMinor;
        totals.borrowedRepaidMinor += b.confirmedRepaidMinor;
        totals.borrowedOutstandingMinor += b.outstandingMinor;
      }
    }
  }

  return totals;
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  calculateLoanBalance,
  calculatePersonalLoanTotals,
  type LoanRecord,
  type LoanRepaymentRecord,
} from "../src/lib/domain/loans.ts";

const migration0007 = readFileSync(
  new URL("../supabase/migrations/0007_personal_loans.sql", import.meta.url),
  "utf8",
);

describe("Phase 4 Personal Loans domain & repayment math", () => {
  const baseLoan: LoanRecord = {
    id: "loan-1",
    lenderUserId: "u-alice",
    borrowerUserId: "u-bob",
    principalMinor: 1000000, // LKR 10,000.00
    status: "acknowledged",
  };

  it("ignores unacknowledged, disputed, and cancelled loans in confirmed totals", () => {
    const loans: LoanRecord[] = [
      { ...baseLoan, id: "l-pend", status: "pending_acknowledgement" },
      { ...baseLoan, id: "l-disp", status: "disputed" },
      { ...baseLoan, id: "l-canc", status: "cancelled" },
    ];
    const alice = calculatePersonalLoanTotals("u-alice", loans, []);
    assert.equal(alice.lentPrincipalMinor, 0);
    assert.equal(alice.lentOutstandingMinor, 0);
    assert.equal(alice.lentPendingAckCount, 1);
  });

  it("handles multiple partial repayments and ignores pending/rejected/cancelled in confirmed balance", () => {
    const repayments: LoanRepaymentRecord[] = [
      { id: "r1", loanId: "loan-1", amountMinor: 200000, status: "confirmed" }, // LKR 2,000
      { id: "r2", loanId: "loan-1", amountMinor: 300000, status: "confirmed" }, // LKR 3,000
      { id: "r3", loanId: "loan-1", amountMinor: 150000, status: "pending" },   // LKR 1,500 reserved
      { id: "r4", loanId: "loan-1", amountMinor: 100000, status: "rejected" },  // ignored
      { id: "r5", loanId: "loan-1", amountMinor: 50000, status: "cancelled" },  // ignored
    ];

    const b = calculateLoanBalance(baseLoan, repayments);
    assert.equal(b.confirmedRepaidMinor, 500000);
    assert.equal(b.outstandingMinor, 500000); // LKR 5,000 still confirmed owed
    assert.equal(b.pendingRepaidMinor, 150000); // LKR 1,500 reserved
    assert.equal(b.availableToClaimMinor, 350000); // Only LKR 3,500 available for new claims
  });

  it("separates lender (lent) and borrower (borrowed) perspectives accurately", () => {
    const loans: LoanRecord[] = [
      baseLoan,
      {
        id: "loan-2",
        lenderUserId: "u-carol",
        borrowerUserId: "u-alice",
        principalMinor: 400000, // LKR 4,000
        status: "acknowledged",
      },
    ];
    const repayments: LoanRepaymentRecord[] = [
      { id: "r1", loanId: "loan-1", amountMinor: 250000, status: "confirmed" },
    ];

    const alice = calculatePersonalLoanTotals("u-alice", loans, repayments);
    assert.equal(alice.lentOutstandingMinor, 750000);
    assert.equal(alice.borrowedOutstandingMinor, 400000);
  });

  it("reaches exact zero outstanding when fully repaid", () => {
    const loan: LoanRecord = { ...baseLoan, status: "repaid" };
    const repayments: LoanRepaymentRecord[] = [
      { id: "r1", loanId: "loan-1", amountMinor: 1000000, status: "confirmed" },
    ];
    const b = calculateLoanBalance(loan, repayments);
    assert.equal(b.outstandingMinor, 0);
    assert.equal(b.availableToClaimMinor, 0);
  });
});

describe("Phase 4 Personal Loans SQL security invariants (0007_personal_loans.sql)", () => {
  it("enables strict party-only RLS and revokes direct client mutations", () => {
    assert.match(migration0007, /alter table public\.personal_loans enable row level security/i);
    assert.match(migration0007, /alter table public\.loan_repayments enable row level security/i);
    assert.match(
      migration0007,
      /revoke insert, update, delete on table public\.personal_loans from public, anon, authenticated/i,
    );
    assert.match(
      migration0007,
      /revoke insert, update, delete on table public\.loan_repayments from public, anon, authenticated/i,
    );
  });

  it("reserves pending repayment capacity with FOR UPDATE locking to block concurrent overpayments", () => {
    assert.match(
      migration0007,
      /v_available := v_loan\.principal_lkr_minor - v_confirmed - v_pending/i,
    );
    assert.match(migration0007, /OVERPAYMENT_RESERVED/i);
    assert.match(migration0007, /if v_loan\.borrower_user_id <> v_caller then/i);
    assert.match(migration0007, /if v_rep\.lender_user_id <> v_caller then/i);
    assert.match(migration0007, /if v_rep\.status <> 'pending' then/i);
  });

  it("protects confirmed loans on account deletion while auto-cancelling unacknowledged pending loans", () => {
    assert.match(migration0007, /PENDING_LOAN_REPAYMENTS/i);
    assert.match(migration0007, /OUTSTANDING_LOANS/i);
    assert.match(migration0007, /UNSETTLED_FRIENDS_HANGOUTS/i);
    assert.match(migration0007, /profiles_select_loan_parties/i);
    assert.match(
      migration0007,
      /update public\.personal_loans[\s\S]*set status = 'cancelled'[\s\S]*where status = 'pending_acknowledgement'/i,
    );
  });

  it("registers all 7 loan notification types and fixes search_path on all RPCs", () => {
    const types = [
      "loan_created",
      "loan_acknowledged",
      "loan_disputed",
      "loan_repayment_requested",
      "loan_repayment_confirmed",
      "loan_repayment_rejected",
      "loan_fully_repaid",
    ];
    for (const t of types) {
      assert.match(migration0007, new RegExp(`'${t}'`, "i"));
    }

    const rpcs = [
      "create_personal_loan\\(uuid, text, bigint, text, date, text\\)",
      "respond_to_loan\\(uuid, text, text\\)",
      "record_loan_repayment\\(uuid, bigint, text\\)",
      "respond_loan_repayment\\(uuid, text\\)",
      "cancel_loan_repayment\\(uuid\\)",
      "delete_my_account\\(text\\)",
    ];
    for (const sig of rpcs) {
      assert.match(
        migration0007,
        new RegExp(`revoke all on function public\\.${sig} from public, anon`, "i"),
      );
      assert.match(
        migration0007,
        new RegExp(`grant execute on function public\\.${sig} to authenticated`, "i"),
      );
    }
    assert.match(migration0007, /set search_path = public, pg_temp/i);
  });
});

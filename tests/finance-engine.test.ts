import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import {
  aggregateBalancesByPerson,
  calculateNetBalancesMinor,
  calculatePairwiseDebtsMinor,
  getPersonalBalanceViews,
  type LedgerExpense,
  type LedgerSettlement,
  type LedgerSplit,
} from "../src/lib/domain/balances.ts";
import {
  formatLKRMinor,
  parseLKRToMinor,
  splitExpenseEquallyMinor,
} from "../src/lib/domain/money.ts";
import { buildSimplifiedTransfersMinor } from "../src/lib/domain/settlements.ts";

const phase3Sql = readFileSync(
  resolve(
    process.cwd(),
    "supabase/migrations/0002_phase3_hangouts_expenses_settlements.sql",
  ),
  "utf8",
);

describe("Exact LKR minor-unit money & equal splitting", () => {
  it("parses LKR strings and rejects invalid or zero amounts", () => {
    assert.equal(parseLKRToMinor("1000"), 100000);
    assert.equal(parseLKRToMinor("1,250.5"), 125050);
    assert.equal(parseLKRToMinor("333.34"), 33334);
    assert.throws(() => parseLKRToMinor("0"));
    assert.throws(() => parseLKRToMinor("-100"));
    assert.throws(() => parseLKRToMinor("12.345"));
    assert.throws(() => parseLKRToMinor("abc"));
  });

  it("formats LKR minor units accurately", () => {
    assert.equal(formatLKRMinor(100000), "LKR 1,000.00");
    assert.equal(formatLKRMinor(-33334), "−LKR 333.34");
    assert.equal(formatLKRMinor(400000, { showSign: true }), "+LKR 4,000.00");
    assert.equal(formatLKRMinor(50000, { hideZeroDecimals: true }), "LKR 500");
  });

  it("splits LKR 1,000.00 among 3 people with deterministic remainder allocation", () => {
    const splits = splitExpenseEquallyMinor(100000, ["c", "a", "b"]);
    assert.deepEqual(splits, [
      { userId: "a", shareMinor: 33334 },
      { userId: "b", shareMinor: 33333 },
      { userId: "c", shareMinor: 33333 },
    ]);
    const total = splits.reduce((sum, s) => sum + s.shareMinor, 0);
    assert.equal(total, 100000);
  });

  it("deduplicates participant IDs and rejects empty participants", () => {
    const splits = splitExpenseEquallyMinor(50000, ["u1", "u1", "u2"]);
    assert.equal(splits.length, 2);
    assert.equal(
      splits.reduce((s, x) => s + x.shareMinor, 0),
      50000,
    );
    assert.throws(() => splitExpenseEquallyMinor(1000, []));
  });
});

describe("Balance engine & partial payment invariants", () => {
  it("computes exact LKR 5,000 dinner split across 5 friends summing to zero", () => {
    const members = ["A", "B", "C", "D", "E"];
    const expenses: LedgerExpense[] = [
      { id: "e1", groupId: "g1", hangoutId: "h1", paidBy: "A", amountMinor: 500000, status: "active" },
    ];
    const splits: LedgerSplit[] = splitExpenseEquallyMinor(500000, members).map((s) => ({
      expenseId: "e1",
      userId: s.userId,
      shareMinor: s.shareMinor,
    }));

    const net = calculateNetBalancesMinor(expenses, splits, []);
    assert.equal(net.get("A"), 400000);
    assert.equal(net.get("B"), -100000);
    assert.equal(net.get("C"), -100000);
    assert.equal(net.get("D"), -100000);
    assert.equal(net.get("E"), -100000);

    const sum = [...net.values()].reduce((acc, v) => acc + v, 0);
    assert.equal(sum, 0);
  });

  it("handles multiple partial payments while ignoring pending/rejected/cancelled claims", () => {
    const expenses: LedgerExpense[] = [
      { id: "e1", groupId: "g1", hangoutId: "h1", paidBy: "creditor", amountMinor: 250000, status: "active" },
    ];
    const splits: LedgerSplit[] = [
      { expenseId: "e1", userId: "debtor", shareMinor: 250000 },
    ];

    // Pending, rejected, cancelled MUST NOT alter balance
    const nonConfirmed: LedgerSettlement[] = [
      { id: "s1", groupId: "g1", fromUserId: "debtor", toUserId: "creditor", amountMinor: 50000, status: "pending" },
      { id: "s2", groupId: "g1", fromUserId: "debtor", toUserId: "creditor", amountMinor: 75000, status: "rejected" },
      { id: "s3", groupId: "g1", fromUserId: "debtor", toUserId: "creditor", amountMinor: 100000, status: "cancelled" },
    ];
    const beforeDebts = calculatePairwiseDebtsMinor(expenses, splits, nonConfirmed);
    assert.equal(beforeDebts[0]?.amountMinor, 250000);

    // First confirmed partial: LKR 500 -> remaining LKR 2,000
    const afterFirst: LedgerSettlement[] = [
      ...nonConfirmed,
      { id: "s4", groupId: "g1", fromUserId: "debtor", toUserId: "creditor", amountMinor: 50000, status: "confirmed" },
    ];
    const debts1 = calculatePairwiseDebtsMinor(expenses, splits, afterFirst);
    assert.equal(debts1[0]?.amountMinor, 200000);

    // Second confirmed partial: LKR 1,000 -> remaining LKR 1,000
    const afterSecond: LedgerSettlement[] = [
      ...afterFirst,
      { id: "s5", groupId: "g1", fromUserId: "debtor", toUserId: "creditor", amountMinor: 100000, status: "confirmed" },
    ];
    const debts2 = calculatePairwiseDebtsMinor(expenses, splits, afterSecond);
    assert.equal(debts2[0]?.amountMinor, 100000);

    // Final confirmed partial: LKR 1,000 -> settled (0)
    const afterThird: LedgerSettlement[] = [
      ...afterSecond,
      { id: "s6", groupId: "g1", fromUserId: "debtor", toUserId: "creditor", amountMinor: 100000, status: "confirmed" },
    ];
    assert.equal(calculatePairwiseDebtsMinor(expenses, splits, afterThird).length, 0);
  });

  it("preserves cross-group isolation and builds personal balance views", () => {
    const expenses: LedgerExpense[] = [
      { id: "e1", groupId: "g1", hangoutId: null, paidBy: "bob", amountMinor: 100000, status: "active" },
      { id: "e2", groupId: "g2", hangoutId: null, paidBy: "alice", amountMinor: 60000, status: "active" },
    ];
    const splits: LedgerSplit[] = [
      { expenseId: "e1", userId: "alice", shareMinor: 100000 },
      { expenseId: "e2", userId: "bob", shareMinor: 60000 },
    ];

    const debts = calculatePairwiseDebtsMinor(expenses, splits, []);
    assert.equal(debts.length, 2);

    const aliceView = getPersonalBalanceViews("alice", debts);
    assert.equal(aliceView.totalToGiveMinor, 100000);
    assert.equal(aliceView.totalToReceiveMinor, 60000);
    assert.equal(aliceView.netMinor, -40000);

    const simplified = buildSimplifiedTransfersMinor(
      calculateNetBalancesMinor(expenses, splits, []),
    );
    assert.deepEqual(simplified, [
      { fromMemberId: "alice", toMemberId: "bob", amountMinor: 40000 },
    ]);
  });

  it("aggregates mutual cross-group debts into ONE net row per person", () => {
    const expenses: LedgerExpense[] = [
      { id: "e1", groupId: "gA", hangoutId: null, paidBy: "zimam", amountMinor: 200000, status: "active" },
      { id: "e2", groupId: "gB", hangoutId: null, paidBy: "afeef", amountMinor: 300000, status: "active" },
    ];
    const splits: LedgerSplit[] = [
      { expenseId: "e1", userId: "afeef", shareMinor: 200000 },
      { expenseId: "e2", userId: "zimam", shareMinor: 300000 },
    ];

    const debts = calculatePairwiseDebtsMinor(expenses, splits, []);
    const afeefByPerson = aggregateBalancesByPerson("afeef", debts);

    assert.equal(afeefByPerson.iHaveToGiveByPerson.length, 0);
    assert.equal(afeefByPerson.theyHaveToGiveMeByPerson.length, 1);
    assert.equal(afeefByPerson.theyHaveToGiveMeByPerson[0]?.personId, "zimam");
    assert.equal(afeefByPerson.theyHaveToGiveMeByPerson[0]?.netMinor, 100000);
    assert.equal(afeefByPerson.theyHaveToGiveMeByPerson[0]?.groups.length, 2);
  });
});

describe("Phase 3 SQL migration security invariants (0002_phase3_hangouts_expenses_settlements.sql)", () => {
  it("enables RLS on all Phase 3+ tables", () => {
    for (const table of [
      "hangouts",
      "hangout_participants",
      "expenses",
      "expense_splits",
      "settlements",
      "settlement_events",
      "notifications",
      "activity_logs",
    ]) {
      assert.match(
        phase3Sql,
        new RegExp(`alter table public\\.${table} enable row level security`, "i"),
      );
    }
  });

  it("restricts settlement confirmation to the creditor with row-level locking", () => {
    assert.match(
      phase3Sql,
      /create or replace function public\.respond_to_payment_claim\([\s\S]*?v_settlement\.to_user_id <> v_actor_id/i,
    );
    assert.match(
      phase3Sql,
      /create or replace function public\.respond_to_payment_claim\([\s\S]*?for update;/i,
    );
    assert.match(
      phase3Sql,
      /v_settlement\.status <> 'pending'/i,
    );
  });

  it("enforces hangout participant membership on expense splits", () => {
    assert.match(
      phase3Sql,
      /All expense participants must belong to this hangout/i,
    );
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { simplifyDebtsMinor } from "../src/lib/domain/simplify-debts.ts";
import { parseQuickExpense } from "../src/lib/domain/quick-expense-parser.ts";
import { splitExpenseByWeightsMinor } from "../src/lib/domain/custom-splits.ts";

describe("Smart Debt Simplification (min-cash-flow)", () => {
  it("reduces chain debt A -> B -> C to a single transfer A -> C", () => {
    const result = simplifyDebtsMinor([
      { fromUserId: "a", toUserId: "b", amountMinor: 100000 },
      { fromUserId: "b", toUserId: "c", amountMinor: 100000 },
    ]);

    assert.equal(result.originalCount, 2);
    assert.equal(result.simplifiedCount, 1);
    assert.equal(result.savedCount, 1);
    assert.deepEqual(result.transfers, [
      { fromUserId: "a", toUserId: "c", amountMinor: 100000 },
    ]);
  });

  it("cancels circular debts A -> B -> C -> A to zero transfers", () => {
    const result = simplifyDebtsMinor([
      { fromUserId: "a", toUserId: "b", amountMinor: 50000 },
      { fromUserId: "b", toUserId: "c", amountMinor: 50000 },
      { fromUserId: "c", toUserId: "a", amountMinor: 50000 },
    ]);

    assert.equal(result.simplifiedCount, 0);
    assert.equal(result.savedCount, 3);
    assert.deepEqual(result.transfers, []);
  });

  it("preserves exact net balances across multi-party uneven debts", () => {
    const debts = [
      { fromUserId: "a", toUserId: "b", amountMinor: 120050 },
      { fromUserId: "b", toUserId: "c", amountMinor: 70025 },
      { fromUserId: "d", toUserId: "a", amountMinor: 30000 },
      { fromUserId: "d", toUserId: "c", amountMinor: 40025 },
    ];
    const result = simplifyDebtsMinor(debts);

    const net = (list: typeof result.transfers) => {
      const m = new Map<string, number>();
      for (const d of list) {
        m.set(d.fromUserId, (m.get(d.fromUserId) ?? 0) - d.amountMinor);
        m.set(d.toUserId, (m.get(d.toUserId) ?? 0) + d.amountMinor);
      }
      return m;
    };

    const before = net(debts);
    const after = net(result.transfers);
    for (const [uid, val] of before.entries()) {
      assert.equal(after.get(uid) ?? 0, val);
    }
    assert.ok(result.simplifiedCount <= result.originalCount);
  });
});

describe("Quick Expense natural-language parser", () => {
  const people = [
    { id: "u1", displayName: "Afeef Zeed", username: "afeef" },
    { id: "u2", displayName: "Zimam Ali", username: "zimam" },
    { id: "u3", displayName: "Ajee Perera", username: "ajee" },
  ];

  it("parses amount, title, and mentioned participants", () => {
    const res = parseQuickExpense(
      "Paid 4500 for dinner with Zimam and Ajee",
      people,
      "u1",
    );

    assert.equal(res.amount, "4500");
    assert.equal(res.title, "Dinner");
    assert.deepEqual(res.participantIds.sort(), ["u1", "u2", "u3"]);
    assert.equal(res.paidById, null);
  });

  it("parses k-shorthand amounts and @username mentions", () => {
    const res = parseQuickExpense("2.5k pizza with @zimam", people, "u1");
    assert.equal(res.amount, "2500");
    assert.equal(res.title, "Pizza");
    assert.deepEqual(res.participantIds.sort(), ["u1", "u2"]);
  });

  it("detects explicit payer from sentence", () => {
    const res = parseQuickExpense("Zimam paid 1,250.50 for uber", people, "u1");
    assert.equal(res.amount, "1250.50");
    assert.equal(res.title, "Uber");
    assert.equal(res.paidById, "u2");
  });
});

describe("Custom weighted splits", () => {
  it("splits LKR 1,000 in 2:1 ratio with deterministic remainder", () => {
    const res = splitExpenseByWeightsMinor(100000, [
      { userId: "a", weight: 2 },
      { userId: "b", weight: 1 },
    ]);
    assert.equal(res[0]!.shareMinor + res[1]!.shareMinor, 100000);
    assert.equal(res[0]!.shareMinor, 66667);
    assert.equal(res[1]!.shareMinor, 33333);
  });
});

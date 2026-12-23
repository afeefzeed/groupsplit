import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  calculateNetBalancesMinor,
  calculatePairwiseDebtsMinor,
  getPersonalBalanceViews,
} from "../src/lib/domain/balances.ts";
import { splitExpenseEquallyMinor } from "../src/lib/domain/money.ts";

const migration0006 = readFileSync(
  new URL("../supabase/migrations/0006_friends_hangouts.sql", import.meta.url),
  "utf8",
);

describe("Phase 3 Friends-Only Hangouts SQL invariants (0006_friends_hangouts.sql)", () => {
  it("distinguishes group and friends hangouts with strict CHECK constraints", () => {
    assert.match(migration0006, /hangout_type in \('group', 'friends'\)/i);
    assert.match(
      migration0006,
      /\(hangout_type = 'group' and group_id is not null\)\s+or \(hangout_type = 'friends' and group_id is null\)/i,
    );
    assert.match(migration0006, /constraint expenses_scope_required check/i);
    assert.match(migration0006, /constraint settlements_scope_required check/i);
    assert.match(migration0006, /constraint activity_logs_scope_required check/i);
  });

  it("enforces accepted-friendship check and automatic creator inclusion in create_friends_hangout", () => {
    assert.match(migration0006, /if not public\.are_friends\(v_caller, v_friend_id\) then/i);
    assert.match(migration0006, /NON_FRIEND_PARTICIPANT/i);
    assert.match(migration0006, /values \(v_hangout_id, v_caller\)/i);
  });

  it("authorises friends hangouts via hangout_participants (independent of live friendship status)", () => {
    assert.match(migration0006, /create or replace function public\.is_hangout_participant/i);
    assert.match(migration0006, /group_id is null and public\.is_hangout_participant\(id\)/i);
    assert.match(
      migration0006,
      /group_id is null and hangout_id is not null and public\.is_hangout_participant\(hangout_id\)/i,
    );
    // Access policy must NOT depend on public.are_friends so historical records stay intact
    const rlsSection = migration0006.slice(migration0006.indexOf("-- 5. Update RLS policies"));
    assert.doesNotMatch(
      rlsSection.slice(0, rlsSection.indexOf("-- 6. New RPC")),
      /are_friends/i,
    );
  });

  it("protects concurrent settlement claims and responses with FOR UPDATE row locks", () => {
    assert.match(migration0006, /claim_friends_hangout_payment/i);
    assert.match(migration0006, /if p_amount_lkr_minor > v_outstanding then/i);
    assert.match(migration0006, /if v_row\.to_user_id <> v_caller then/i);
    assert.match(migration0006, /if v_row\.status <> 'pending' then/i);
    assert.match(migration0006, /for update/i);
  });

  it("fixes search_path and revokes anon/public execution on all new/updated RPCs", () => {
    const rpcSigs = [
      "is_hangout_participant\\(uuid\\)",
      "create_friends_hangout\\(text, text, date, text, uuid\\[\\]\\)",
      "create_expense\\(uuid, text, bigint, uuid, date, text, uuid\\[\\]\\)",
      "get_friends_hangout_outstanding_minor\\(uuid, uuid, uuid\\)",
      "claim_friends_hangout_payment\\(uuid, uuid, bigint, text\\)",
      "respond_to_payment_claim\\(uuid, text, text\\)",
    ];
    for (const sig of rpcSigs) {
      assert.match(
        migration0006,
        new RegExp(`revoke all on function public\\.${sig} from public, anon`, "i"),
      );
      assert.match(
        migration0006,
        new RegExp(`grant execute on function public\\.${sig} to authenticated`, "i"),
      );
    }
    assert.match(migration0006, /set search_path = public, pg_temp/i);
  });
});

describe("Phase 3 Friends Hangout expense splitting & partial settlement math", () => {
  it("splits friends-hangout bill equally with exact remainder allocation and excludes non-participants", () => {
    const participants = ["u-alice", "u-bob", "u-carol"];
    const splits = splitExpenseEquallyMinor(100000, participants); // LKR 1,000.00
    assert.equal(splits.reduce((s, r) => s + r.shareMinor, 0), 100000);
    assert.deepEqual(
      splits.map((s) => s.shareMinor),
      [33334, 33333, 33333],
    );

    const expenses = [
      {
        id: "exp-1",
        groupId: "hangout:fh-1",
        hangoutId: "fh-1",
        paidBy: "u-alice",
        amountMinor: 100000,
        status: "active" as const,
      },
    ];
    const ledgerSplits = splits.map((s) => ({
      expenseId: "exp-1",
      userId: s.userId,
      shareMinor: s.shareMinor,
    }));

    // Partial confirmed payment from Bob reduces balance; pending/rejected ignored
    const settlements = [
      {
        id: "set-1",
        groupId: "hangout:fh-1",
        fromUserId: "u-bob",
        toUserId: "u-alice",
        amountMinor: 10000,
        status: "confirmed" as const,
      },
      {
        id: "set-2",
        groupId: "hangout:fh-1",
        fromUserId: "u-bob",
        toUserId: "u-alice",
        amountMinor: 5000,
        status: "pending" as const,
      },
      {
        id: "set-3",
        groupId: "hangout:fh-1",
        fromUserId: "u-carol",
        toUserId: "u-alice",
        amountMinor: 5000,
        status: "rejected" as const,
      },
    ];

    const net = calculateNetBalancesMinor(expenses, ledgerSplits, settlements);
    assert.equal(net.get("u-dan") ?? 0, 0); // non-participant never charged
    let sum = 0;
    for (const v of net.values()) sum += v;
    assert.equal(sum, 0);

    const pairwise = calculatePairwiseDebtsMinor(expenses, ledgerSplits, settlements);
    const aliceView = getPersonalBalanceViews("u-alice", pairwise);
    assert.equal(aliceView.totalToReceiveMinor, 23333 + 33333);
  });
});

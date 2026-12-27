import type { PairwiseDebt } from "@/lib/domain/balances";

export interface SimplifiedTransfer {
  fromUserId: string;
  toUserId: string;
  amountMinor: number;
}

export interface DebtSimplificationResult {
  transfers: SimplifiedTransfer[];
  originalCount: number;
  simplifiedCount: number;
  savedCount: number;
}

/**
 * Computes the minimum-transfer settlement plan using a greedy min-cash-flow
 * graph algorithm in exact integer minor units (1 LKR = 100 cents).
 *
 * Example:
 * - A owes B LKR 1,000 and B owes C LKR 1,000
 * - Result: A pays C LKR 1,000 (2 debts -> 1 transfer, 1 transfer saved)
 *
 * Guarantee: Preserves every member's exact net balance and never creates or
 * loses a single cent.
 */
export function simplifyDebtsMinor(
  debts: readonly Pick<PairwiseDebt, "fromUserId" | "toUserId" | "amountMinor">[],
): DebtSimplificationResult {
  const originalCount = debts.filter((d) => d.amountMinor > 0).length;
  const netByUser = new Map<string, number>();

  for (const debt of debts) {
    if (debt.amountMinor <= 0 || debt.fromUserId === debt.toUserId) continue;
    netByUser.set(
      debt.fromUserId,
      (netByUser.get(debt.fromUserId) ?? 0) - debt.amountMinor,
    );
    netByUser.set(
      debt.toUserId,
      (netByUser.get(debt.toUserId) ?? 0) + debt.amountMinor,
    );
  }

  const debtors: Array<{ userId: string; amount: number }> = [];
  const creditors: Array<{ userId: string; amount: number }> = [];

  for (const [userId, net] of netByUser.entries()) {
    if (net < 0) debtors.push({ userId, amount: Math.abs(net) });
    else if (net > 0) creditors.push({ userId, amount: net });
  }

  // Largest amounts first for deterministic minimal transfers
  debtors.sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));
  creditors.sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));

  const transfers: SimplifiedTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i]!;
    const creditor = creditors[j]!;
    const settleMinor = Math.min(debtor.amount, creditor.amount);

    if (settleMinor > 0) {
      transfers.push({
        fromUserId: debtor.userId,
        toUserId: creditor.userId,
        amountMinor: settleMinor,
      });
    }

    debtor.amount -= settleMinor;
    creditor.amount -= settleMinor;

    if (debtor.amount === 0) i += 1;
    if (creditor.amount === 0) j += 1;
  }

  const simplifiedCount = transfers.length;
  return {
    transfers,
    originalCount,
    simplifiedCount,
    savedCount: Math.max(0, originalCount - simplifiedCount),
  };
}

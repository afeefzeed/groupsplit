/**
 * Exact integer minor-unit balance calculation engine for GroupSplit.
 *
 * Core financial invariants:
 * - All arithmetic uses safe integer minor units (1 LKR = 100 cents).
 * - Only `active` expenses and `confirmed` settlements affect balances.
 * - `pending`, `rejected`, `cancelled`, and `reversed` claims NEVER alter balances.
 * - Total sum of net balances across all members in a group ALWAYS equals 0.
 */

export interface LedgerExpense {
  id: string;
  groupId: string;
  hangoutId: string | null;
  paidBy: string;
  amountMinor: number;
  status: "active" | "reversed";
}

export interface LedgerSplit {
  expenseId: string;
  userId: string;
  shareMinor: number;
}

export interface LedgerSettlement {
  id: string;
  groupId: string;
  fromUserId: string;
  toUserId: string;
  amountMinor: number;
  status: "pending" | "confirmed" | "rejected" | "cancelled" | "reversed";
}

export interface PairwiseDebt {
  groupId: string;
  fromUserId: string; // debtor
  toUserId: string; // creditor
  amountMinor: number; // strictly > 0
}

export interface NetBalanceResult {
  memberId: string;
  netMinor: number;
}

function pairKey(groupId: string, a: string, b: string): string {
  return `${groupId}::${a}::${b}`;
}

/**
 * Computes net balances per member (positive = owed to member, negative = member owes).
 */
export function calculateNetBalancesMinor(
  expenses: readonly LedgerExpense[],
  splits: readonly LedgerSplit[],
  settlements: readonly LedgerSettlement[],
): Map<string, number> {
  const balances = new Map<string, number>();
  const expenseMap = new Map<string, LedgerExpense>();

  const add = (userId: string, delta: number) => {
    balances.set(userId, (balances.get(userId) ?? 0) + delta);
  };

  for (const expense of expenses) {
    if (expense.status !== "active") continue;
    expenseMap.set(expense.id, expense);
    add(expense.paidBy, expense.amountMinor);
  }

  for (const split of splits) {
    if (!expenseMap.has(split.expenseId)) continue;
    add(split.userId, -split.shareMinor);
  }

  for (const settlement of settlements) {
    if (settlement.status !== "confirmed") continue;
    // Debtor paying creditor reduces debtor's debt (increases net) and reduces creditor's receivable (decreases net)
    add(settlement.fromUserId, settlement.amountMinor);
    add(settlement.toUserId, -settlement.amountMinor);
  }

  return balances;
}

/**
 * Computes exact pairwise outstanding debts per group, preserving group isolation.
 * Only `active` expenses and `confirmed` settlements reduce obligations.
 */
export function calculatePairwiseDebtsMinor(
  expenses: readonly LedgerExpense[],
  splits: readonly LedgerSplit[],
  settlements: readonly LedgerSettlement[],
): PairwiseDebt[] {
  const expenseMap = new Map<string, LedgerExpense>();
  for (const expense of expenses) {
    if (expense.status === "active") {
      expenseMap.set(expense.id, expense);
    }
  }

  // Canonical directed balance: key(group, lowUser, highUser) > 0 means lowUser owes highUser
  const directed = new Map<string, number>();

  const recordObligation = (
    groupId: string,
    debtor: string,
    creditor: string,
    amountMinor: number,
  ) => {
    if (debtor === creditor || amountMinor === 0) return;
    if (debtor.localeCompare(creditor) < 0) {
      const k = pairKey(groupId, debtor, creditor);
      directed.set(k, (directed.get(k) ?? 0) + amountMinor);
    } else {
      const k = pairKey(groupId, creditor, debtor);
      directed.set(k, (directed.get(k) ?? 0) - amountMinor);
    }
  };

  for (const split of splits) {
    const expense = expenseMap.get(split.expenseId);
    if (!expense) continue;
    recordObligation(expense.groupId, split.userId, expense.paidBy, split.shareMinor);
  }

  for (const settlement of settlements) {
    if (settlement.status !== "confirmed") continue;
    // Confirmed repayment from debtor -> creditor offsets obligation
    recordObligation(
      settlement.groupId,
      settlement.fromUserId,
      settlement.toUserId,
      -settlement.amountMinor,
    );
  }

  const results: PairwiseDebt[] = [];
  for (const [key, value] of directed.entries()) {
    if (value === 0) continue;
    const [groupId, lowUser, highUser] = key.split("::");
    if (!groupId || !lowUser || !highUser) continue;

    if (value > 0) {
      results.push({
        groupId,
        fromUserId: lowUser,
        toUserId: highUser,
        amountMinor: value,
      });
    } else {
      results.push({
        groupId,
        fromUserId: highUser,
        toUserId: lowUser,
        amountMinor: Math.abs(value),
      });
    }
  }

  return results.sort((a, b) => b.amountMinor - a.amountMinor);
}

/**
 * Splits pairwise debts into personal "I Have to Give" and "They Have to Give Me" views.
 */
export function getPersonalBalanceViews(
  currentUserId: string,
  debts: readonly PairwiseDebt[],
): {
  iHaveToGive: PairwiseDebt[];
  theyHaveToGiveMe: PairwiseDebt[];
  totalToGiveMinor: number;
  totalToReceiveMinor: number;
  netMinor: number;
} {
  const iHaveToGive = debts.filter((d) => d.fromUserId === currentUserId);
  const theyHaveToGiveMe = debts.filter((d) => d.toUserId === currentUserId);

  const totalToGiveMinor = iHaveToGive.reduce((sum, d) => sum + d.amountMinor, 0);
  const totalToReceiveMinor = theyHaveToGiveMe.reduce(
    (sum, d) => sum + d.amountMinor,
    0,
  );

  return {
    iHaveToGive,
    theyHaveToGiveMe,
    totalToGiveMinor,
    totalToReceiveMinor,
    netMinor: totalToReceiveMinor - totalToGiveMinor,
  };
}

export interface PersonGroupSlice {
  groupId: string;
  /** Signed minor units from currentUser's perspective: + means person owes you, - means you owe person. */
  signedMinor: number;
}

export interface PersonNetBalance {
  personId: string;
  /** Net amount from currentUser's perspective: + means person owes you, - means you owe person. */
  netMinor: number;
  groups: PersonGroupSlice[];
}

/**
 * Aggregates pairwise group debts into ONE net row per person across all groups,
 * while preserving the underlying per-group slices for auditable settlement actions.
 */
export function aggregateBalancesByPerson(
  currentUserId: string,
  debts: readonly PairwiseDebt[],
): {
  iHaveToGiveByPerson: PersonNetBalance[];
  theyHaveToGiveMeByPerson: PersonNetBalance[];
  totalToGiveMinor: number;
  totalToReceiveMinor: number;
  netMinor: number;
} {
  const byPerson = new Map<string, PersonGroupSlice[]>();

  for (const debt of debts) {
    if (debt.fromUserId === currentUserId) {
      const slices = byPerson.get(debt.toUserId) ?? [];
      slices.push({ groupId: debt.groupId, signedMinor: -debt.amountMinor });
      byPerson.set(debt.toUserId, slices);
    } else if (debt.toUserId === currentUserId) {
      const slices = byPerson.get(debt.fromUserId) ?? [];
      slices.push({ groupId: debt.groupId, signedMinor: debt.amountMinor });
      byPerson.set(debt.fromUserId, slices);
    }
  }

  const iHaveToGiveByPerson: PersonNetBalance[] = [];
  const theyHaveToGiveMeByPerson: PersonNetBalance[] = [];

  for (const [personId, groups] of byPerson.entries()) {
    const netMinor = groups.reduce((sum, g) => sum + g.signedMinor, 0);
    if (netMinor < 0) {
      iHaveToGiveByPerson.push({ personId, netMinor, groups });
    } else if (netMinor > 0) {
      theyHaveToGiveMeByPerson.push({ personId, netMinor, groups });
    }
  }

  iHaveToGiveByPerson.sort((a, b) => a.netMinor - b.netMinor);
  theyHaveToGiveMeByPerson.sort((a, b) => b.netMinor - a.netMinor);

  const totalToGiveMinor = iHaveToGiveByPerson.reduce(
    (sum, p) => sum + Math.abs(p.netMinor),
    0,
  );
  const totalToReceiveMinor = theyHaveToGiveMeByPerson.reduce(
    (sum, p) => sum + p.netMinor,
    0,
  );

  return {
    iHaveToGiveByPerson,
    theyHaveToGiveMeByPerson,
    totalToGiveMinor,
    totalToReceiveMinor,
    netMinor: totalToReceiveMinor - totalToGiveMinor,
  };
}

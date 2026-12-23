/**
 * Minimum-cash-flow settlement simplification helper.
 * Produces suggested transfers that clear all net balances without altering
 * underlying original expense attribution.
 */

export interface SimplifiedTransfer {
  fromMemberId: string;
  toMemberId: string;
  amountMinor: number;
}

export function buildSimplifiedTransfersMinor(
  netBalances: ReadonlyMap<string, number>,
): SimplifiedTransfer[] {
  const debtors: Array<{ id: string; amount: number }> = [];
  const creditors: Array<{ id: string; amount: number }> = [];

  for (const [id, net] of netBalances.entries()) {
    if (net < 0) debtors.push({ id, amount: Math.abs(net) });
    else if (net > 0) creditors.push({ id, amount: net });
  }

  debtors.sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
  creditors.sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));

  const transfers: SimplifiedTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i]!;
    const creditor = creditors[j]!;
    const settled = Math.min(debtor.amount, creditor.amount);

    if (settled > 0) {
      transfers.push({
        fromMemberId: debtor.id,
        toMemberId: creditor.id,
        amountMinor: settled,
      });
    }

    debtor.amount -= settled;
    creditor.amount -= settled;

    if (debtor.amount === 0) i++;
    if (creditor.amount === 0) j++;
  }

  return transfers;
}

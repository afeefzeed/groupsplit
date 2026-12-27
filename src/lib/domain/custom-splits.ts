/**
 * Exact integer minor-unit custom/weighted expense splitter.
 * Uses deterministic largest-remainder allocation so shares ALWAYS sum to
 * the exact expense total without losing or creating a single cent.
 */
export function splitExpenseByWeightsMinor(
  amountMinor: number,
  weights: ReadonlyArray<{ userId: string; weight: number }>,
): Array<{ userId: string; shareMinor: number }> {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new Error("Expense amount must be greater than LKR 0.00.");
  }

  const positive = weights
    .filter((w) => Number.isFinite(w.weight) && w.weight > 0)
    .sort((a, b) => a.userId.localeCompare(b.userId));

  if (positive.length === 0) {
    throw new Error("Enter at least one positive share weight.");
  }

  const totalWeight = positive.reduce((sum, w) => sum + w.weight, 0);
  const raw = positive.map((w) => {
    const exact = (amountMinor * w.weight) / totalWeight;
    const base = Math.floor(exact);
    return { userId: w.userId, base, frac: exact - base };
  });

  let remainder = amountMinor - raw.reduce((sum, r) => sum + r.base, 0);

  const byRemainder = [...raw].sort(
    (a, b) => b.frac - a.frac || a.userId.localeCompare(b.userId),
  );
  for (let i = 0; i < byRemainder.length && remainder > 0; i += 1) {
    byRemainder[i]!.base += 1;
    remainder -= 1;
  }

  return raw.map((r) => ({ userId: r.userId, shareMinor: r.base }));
}

/**
 * Exact integer minor-unit helpers for LKR (1 LKR = 100 cents).
 * NEVER use floating-point arithmetic for financial calculations.
 */

export function parseLKRToMinor(input: string | number): number {
  const raw = typeof input === "number" ? input.toFixed(2) : input.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error("Enter a valid positive LKR amount (up to 2 decimals).");
  }

  const [wholePart, fracPart = ""] = raw.split(".");
  const whole = Number.parseInt(wholePart, 10);
  const cents = Number.parseInt(fracPart.padEnd(2, "0"), 10);
  const total = whole * 100 + cents;

  if (!Number.isSafeInteger(total) || total <= 0) {
    throw new Error("Amount must be greater than LKR 0.00.");
  }

  return total;
}

export function formatLKRMinor(
  minor: number,
  options: { showSign?: boolean; hideZeroDecimals?: boolean } = {},
): string {
  const { showSign = false, hideZeroDecimals = false } = options;
  const safeMinor = Math.trunc(minor);
  const sign = safeMinor < 0 ? "−" : showSign && safeMinor > 0 ? "+" : "";
  const absMinor = Math.abs(safeMinor);
  const whole = Math.floor(absMinor / 100);
  const cents = absMinor % 100;

  const formattedWhole = new Intl.NumberFormat("en-LK").format(whole);
  if (hideZeroDecimals && cents === 0) {
    return `${sign}LKR ${formattedWhole}`;
  }

  return `${sign}LKR ${formattedWhole}.${String(cents).padStart(2, "0")}`;
}

export interface EqualSplitAllocation {
  userId: string;
  shareMinor: number;
}

/**
 * Splits an exact integer minor-unit LKR amount equally across selected participants.
 * Remainder cents are distributed deterministically (sorted by userId ascending)
 * so SUM(shareMinor) ALWAYS equals amountMinor with zero money created or lost.
 *
 * Example: LKR 1,000.00 (100000) / 3 -> [33334, 33333, 33333].
 */
export function splitExpenseEquallyMinor(
  amountMinor: number,
  participantIds: readonly string[],
): EqualSplitAllocation[] {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new Error("Expense amount must be a positive integer in minor units.");
  }

  const uniqueSorted = [...new Set(participantIds)].sort((a, b) =>
    a.localeCompare(b),
  );
  if (uniqueSorted.length === 0) {
    throw new Error("At least one participant is required to split an expense.");
  }

  const count = uniqueSorted.length;
  const baseShare = Math.floor(amountMinor / count);
  const remainder = amountMinor % count;

  return uniqueSorted.map((userId, index) => ({
    userId,
    shareMinor: baseShare + (index < remainder ? 1 : 0),
  }));
}

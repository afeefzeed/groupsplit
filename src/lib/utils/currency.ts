export const DEFAULT_CURRENCY = "LKR" as const;

export interface FormatCurrencyOptions {
  /** Include decimals even for whole-rupee amounts. Defaults to true for precision. */
  showDecimals?: boolean;
  /** Prefix positive amounts with '+' (useful for net balance deltas). */
  showSign?: boolean;
  /** Use compact formatting such as 'LKR 12.5K' for tight spaces. */
  compact?: boolean;
}

/**
 * Format an amount in Sri Lankan Rupees (LKR).
 * All values in Phase 1 sample data are stored as whole rupees or decimals in LKR.
 */
export function formatLKR(
  amount: number,
  options: FormatCurrencyOptions = {},
): string {
  const { showDecimals = false, showSign = false, compact = false } = options;
  const absAmount = Math.abs(amount);
  const sign = amount < 0 ? "−" : showSign && amount > 0 ? "+" : "";

  if (compact && absAmount >= 1000) {
    const formattedCompact = new Intl.NumberFormat("en-LK", {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(absAmount);
    return `${sign}LKR ${formattedCompact}`;
  }

  const formatted = new Intl.NumberFormat("en-LK", {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(absAmount);

  return `${sign}LKR ${formatted}`;
}

/**
 * Split formatted LKR into prefix and numeric value for expressive typography.
 */
export function formatLKRParts(amount: number, showDecimals = false): {
  sign: string;
  currency: string;
  value: string;
} {
  const sign = amount < 0 ? "−" : "";
  const value = new Intl.NumberFormat("en-LK", {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(Math.abs(amount));

  return { sign, currency: DEFAULT_CURRENCY, value };
}

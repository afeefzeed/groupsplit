export interface QuickExpenseParticipant {
  id: string;
  displayName: string;
  username: string;
}

export interface ParsedQuickExpense {
  amount: string | null;
  title: string | null;
  participantIds: string[];
  paidById: string | null;
}

/**
 * Smart local natural-language parser for "Type-to-Add Expense".
 *
 * Examples:
 * - "Paid 4500 for dinner with Zimam and Ajee"
 * - "uber 1,250.50 with @zimam"
 * - "2.5k pizza with kasun, afeef"
 * - "3000 lunch"
 */
export function parseQuickExpense(
  input: string,
  participants: readonly QuickExpenseParticipant[],
  currentUserId: string,
): ParsedQuickExpense {
  const raw = input.trim();
  if (!raw) {
    return { amount: null, title: null, participantIds: [], paidById: null };
  }

  // 1. Extract amount (supports commas, decimals, LKR/Rs prefix/suffix, and "k" shorthand)
  let amount: string | null = null;
  let working = raw;

  const amountRegex =
    /(?:(?:lkr|rs\.?)\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(k)?(?:\s*(?:lkr|rs\.?))?\b/i;
  const amountMatch = working.match(amountRegex);

  if (amountMatch) {
    const numStr = amountMatch[1]!.replaceAll(",", "");
    const hasK = Boolean(amountMatch[2]);
    const parsedNum = Number(numStr) * (hasK ? 1000 : 1);
    if (Number.isFinite(parsedNum) && parsedNum > 0) {
      amount = Number.isInteger(parsedNum)
        ? String(parsedNum)
        : parsedNum.toFixed(2);
      working = working.replace(amountMatch[0], " ");
    }
  }

  // 2. Detect explicit payer ("Zimam paid ...")
  let paidById: string | null = null;
  const lowerRaw = raw.toLowerCase();
  for (const p of participants) {
    const firstName = p.displayName.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
    const uname = p.username.toLowerCase();
    if (
      (firstName && new RegExp(`\\b${escapeRegExp(firstName)}\\s+paid\\b`, "i").test(lowerRaw)) ||
      (uname && new RegExp(`@?${escapeRegExp(uname)}\\s+paid\\b`, "i").test(lowerRaw))
    ) {
      paidById = p.id;
      break;
    }
  }

  // 3. Match mentioned participants by @username, username, display name, or first name
  const mentionedIds: string[] = [];
  for (const p of participants) {
    const tokens = [
      `@${p.username}`,
      p.username,
      p.displayName.trim(),
      p.displayName.trim().split(/\s+/)[0] ?? "",
    ].filter((t) => t.length >= 2);

    const matched = tokens.some((token) => {
      const pattern = token.startsWith("@")
        ? new RegExp(`${escapeRegExp(token)}\\b`, "i")
        : new RegExp(`\\b${escapeRegExp(token)}\\b`, "i");
      return pattern.test(raw);
    });

    if (matched && !mentionedIds.includes(p.id)) {
      mentionedIds.push(p.id);
    }
  }

  // If user mentioned specific people ("with Zimam"), include the creator/payer too
  let participantIds = mentionedIds;
  if (mentionedIds.length > 0) {
    const anchor = paidById ?? currentUserId;
    if (
      participants.some((p) => p.id === anchor) &&
      !participantIds.includes(anchor)
    ) {
      participantIds = [anchor, ...participantIds];
    }
  }

  // 4. Clean remaining text into a crisp title
  let title = working;

  // Strip "with ..." trailing participant clause if we matched participants
  if (mentionedIds.length > 0) {
    title = title.replace(/\bwith\b[\s\S]*$/i, " ");
  }

  // Strip common filler words and matched participant names
  for (const p of participants) {
    const firstName = p.displayName.trim().split(/\s+/)[0] ?? "";
    for (const token of [`@${p.username}`, p.username, p.displayName.trim(), firstName]) {
      if (token.length >= 2) {
        const re = token.startsWith("@")
          ? new RegExp(`${escapeRegExp(token)}\\b`, "gi")
          : new RegExp(`\\b${escapeRegExp(token)}\\b`, "gi");
        title = title.replace(re, " ");
      }
    }
  }

  title = title
    .replace(/\b(i|we|paid|pay|spent|spend|for|on|split|among|between|and|me|rs\.?|lkr)\b/gi, " ")
    .replace(/[,;:.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (title.length > 0) {
    title = title[0]!.toUpperCase() + title.slice(1);
  }

  return {
    amount,
    title: title.length > 0 ? title : null,
    participantIds,
    paidById,
  };
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

import { randomBytes } from "node:crypto";
import { z } from "zod";

/**
 * Unambiguous 32-character alphabet (excludes 0, O, 1, I) matching
 * PostgreSQL `public.generate_invite_code()` in `0001_phase2_auth_groups.sql`.
 */
export const INVITE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const INVITE_CODE_MIN_LENGTH = 8;
export const INVITE_CODE_MAX_LENGTH = 12;

export function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export const inviteCodeSchema = z
  .string()
  .transform(normalizeInviteCode)
  .refine(
    (code) =>
      code.length >= INVITE_CODE_MIN_LENGTH &&
      code.length <= INVITE_CODE_MAX_LENGTH &&
      /^[A-HJ-NP-Z2-9]+$/.test(code),
    {
      message: "Invitation code must be 8 to 12 valid characters (A–H, J–N, P–Z, 2–9).",
    },
  );

/**
 * Generates a cryptographically secure random group invitation code.
 * 8 characters from a 32-symbol alphabet = 40 bits of entropy.
 * NOTE: Invitation codes are for joining groups ONLY — never authentication.
 */
export function generateInviteCode(length: number = INVITE_CODE_MIN_LENGTH): string {
  if (length < INVITE_CODE_MIN_LENGTH || length > INVITE_CODE_MAX_LENGTH) {
    throw new Error("Invite code length must be between 8 and 12 characters.");
  }

  const bytes = randomBytes(length);
  let code = "";
  for (let i = 0; i < length; i++) {
    const byte = bytes[i] ?? 0;
    code += INVITE_CODE_ALPHABET[byte % INVITE_CODE_ALPHABET.length];
  }
  return code;
}

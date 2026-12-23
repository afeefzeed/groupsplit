import { z } from "zod";

/**
 * Common trivially guessable 4–6 digit PINs rejected during registration and PIN changes.
 */
const DISALLOWED_PINS = new Set([
  "0000",
  "1111",
  "2222",
  "3333",
  "4444",
  "5555",
  "6666",
  "7777",
  "8888",
  "9999",
  "1234",
  "4321",
  "0123",
  "1212",
  "12345",
  "54321",
  "00000",
  "11111",
  "123456",
  "654321",
  "000000",
  "111111",
  "222222",
  "333333",
  "444444",
  "555555",
  "666666",
  "777777",
  "888888",
  "999999",
]);

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * Maps a validated GroupSplit username to a deterministic internal email
 * required by Supabase Auth. Members sign in with username + PIN only.
 */
export function usernameToInternalEmail(username: string): string {
  const normalized = normalizeUsername(username);
  return `${normalized}@users.groupsplit.local`;
}

export const usernameSchema = z
  .string()
  .transform(normalizeUsername)
  .refine((v) => v.length >= 3 && v.length <= 24, {
    message: "Username must be 3 to 24 characters long.",
  })
  .refine((v) => /^[a-z0-9._-]+$/.test(v), {
    message: "Use only lowercase letters, numbers, dots, underscores, or hyphens.",
  });

export const displayNameSchema = z
  .string()
  .trim()
  .min(2, "Display name must be at least 2 characters.")
  .max(60, "Display name must be 60 characters or fewer.");

export const pinSchema = z
  .string()
  .trim()
  .regex(/^\d{4,6}$/, "PIN must be 4 to 6 digits.")
  .refine((v) => !DISALLOWED_PINS.has(v), {
    message: "Choose a less predictable PIN.",
  });

export const loginInputSchema = z.object({
  username: usernameSchema,
  pin: z
    .string()
    .trim()
    .regex(/^\d{4,6}$/, "PIN must be 4 to 6 digits."),
});

export const registerInputSchema = z
  .object({
    displayName: displayNameSchema,
    username: usernameSchema,
    pin: pinSchema,
    confirmPin: z.string().trim(),
  })
  .refine((data) => data.pin === data.confirmPin, {
    message: "PIN confirmation does not match.",
    path: ["confirmPin"],
  });

export const updateProfileInputSchema = z.object({
  displayName: displayNameSchema,
});

export const changePinInputSchema = z
  .object({
    currentPin: z
      .string()
      .trim()
      .regex(/^\d{4,6}$/, "Current PIN must be 4 to 6 digits."),
    newPin: pinSchema,
    confirmNewPin: z.string().trim(),
  })
  .refine((data) => data.newPin === data.confirmNewPin, {
    message: "New PIN confirmation does not match.",
    path: ["confirmNewPin"],
  })
  .refine((data) => data.newPin !== data.currentPin, {
    message: "New PIN must be different from your current PIN.",
    path: ["newPin"],
  });

export const setupPinInputSchema = z
  .object({
    pin: pinSchema,
    confirmPin: z.string().trim(),
  })
  .refine((data) => data.pin === data.confirmPin, {
    message: "PIN confirmation does not match.",
    path: ["confirmPin"],
  });

export const GENERIC_AUTH_ERROR = "Invalid username or PIN.";
export const GENERIC_LOCKOUT_ERROR =
  "Too many failed attempts. Please wait 15 minutes before trying again.";
export const GENERIC_RATE_LIMIT_ERROR =
  "Too many attempts from this device. Please wait a minute and try again.";

export function isValidInternalRedirect(nextPath: string | null | undefined): string {
  if (!nextPath || !nextPath.startsWith("/") || nextPath.startsWith("//")) {
    return "/dashboard";
  }
  return nextPath;
}

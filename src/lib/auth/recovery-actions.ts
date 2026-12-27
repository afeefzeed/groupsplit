"use server";

import { createHmac, randomInt } from "node:crypto";
import { z } from "zod";
import { deriveInternalAuthPassword, hashPin } from "@/lib/auth/pin";
import { getAuthenticatedMember } from "@/lib/auth/session";
import { normalizeUsername, pinSchema, usernameSchema } from "@/lib/auth/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getServerSupabaseEnv } from "@/lib/supabase/env";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 unambiguous chars
const RECOVERY_COUNT = 8;

function generateOneTimeCode(): string {
  let out = "";
  for (let i = 0; i < 8; i += 1) {
    out += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)]!;
  }
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

function hashRecoveryCode(userId: string, rawCode: string, secret: string): string {
  const normalized = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return createHmac("sha256", secret)
    .update(`recovery:${userId}:${normalized}`)
    .digest("hex");
}

export interface GenerateCodesState {
  status: "idle" | "error" | "success";
  message?: string;
  codes?: string[];
}

export async function generateRecoveryCodesAction(): Promise<GenerateCodesState> {
  const member = await getAuthenticatedMember();
  if (!member) {
    return { status: "error", message: "Please sign in first." };
  }

  try {
    const secret = getServerSupabaseEnv().authDerivationSecret;
    const admin = createSupabaseAdminClient();
    const codes = Array.from({ length: RECOVERY_COUNT }, () => generateOneTimeCode());

    await admin.from("recovery_codes").delete().eq("user_id", member.id);

    const rows = codes.map((code) => ({
      user_id: member.id,
      code_hash: hashRecoveryCode(member.id, code, secret),
    }));

    const { error } = await admin.from("recovery_codes").insert(rows);
    if (error) {
      return { status: "error", message: "Could not save recovery codes right now." };
    }

    return {
      status: "success",
      message: "Save these 8 codes somewhere safe. Each code works once and won't be shown again.",
      codes,
    };
  } catch {
    return { status: "error", message: "Could not generate recovery codes right now." };
  }
}

const resetSchema = z
  .object({
    username: usernameSchema,
    recoveryCode: z
      .string()
      .trim()
      .min(8, "Enter your 8-character recovery code.")
      .max(12, "Invalid recovery code format."),
    newPin: pinSchema,
    confirmPin: z.string().trim(),
  })
  .refine((d) => d.newPin === d.confirmPin, {
    message: "PIN confirmation does not match.",
    path: ["confirmPin"],
  });

export interface ResetPinState {
  status: "idle" | "error" | "success";
  message?: string;
}

export async function resetPinWithRecoveryCodeAction(
  _prevState: ResetPinState,
  formData: FormData,
): Promise<ResetPinState> {
  const parsed = resetSchema.safeParse({
    username: formData.get("username"),
    recoveryCode: formData.get("recoveryCode"),
    newPin: formData.get("newPin"),
    confirmPin: formData.get("confirmPin"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check your details and try again.",
    };
  }

  try {
    const secret = getServerSupabaseEnv().authDerivationSecret;
    const admin = createSupabaseAdminClient();
    const normalizedUser = normalizeUsername(parsed.data.username);

    const { data: profile } = await admin
      .from("profiles")
      .select("id, deleted_at")
      .eq("username", normalizedUser)
      .maybeSingle();

    if (!profile || profile.deleted_at) {
      return { status: "error", message: "Invalid username or recovery code." };
    }

    const expectedHash = hashRecoveryCode(profile.id, parsed.data.recoveryCode, secret);

    // Atomically mark ONE matching unused code as used (prevents replay / races)
    const { data: consumed } = await admin
      .from("recovery_codes")
      .update({ used_at: new Date().toISOString() })
      .eq("user_id", profile.id)
      .eq("code_hash", expectedHash)
      .is("used_at", null)
      .select("id")
      .maybeSingle();

    if (!consumed) {
      return { status: "error", message: "Invalid username or recovery code." };
    }

    const newPinHash = await hashPin(parsed.data.newPin);
    const derivedPassword = deriveInternalAuthPassword(profile.id, parsed.data.newPin, secret);

    const [{ error: credErr }, { error: authErr }] = await Promise.all([
      admin
        .from("credentials")
        .update({
          pin_hash: newPinHash,
          failed_attempts: 0,
          locked_until: null,
        })
        .eq("user_id", profile.id),
      admin.auth.admin.updateUserById(profile.id, { password: derivedPassword }),
    ]);

    if (credErr || authErr) {
      return { status: "error", message: "Could not update your PIN right now. Please try again." };
    }

    return {
      status: "success",
      message: "Your PIN has been reset! You can now sign in with your new PIN.",
    };
  } catch {
    return { status: "error", message: "Could not reset PIN right now. Please try again." };
  }
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseLKRToMinor } from "@/lib/domain/money";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface SettlementActionState {
  status: "idle" | "error" | "success";
  message?: string;
}

const claimPaymentSchema = z.object({
  groupId: z.string().uuid(),
  toUserId: z.string().uuid(),
  amount: z.string().trim().min(1, "Enter payment amount."),
  note: z.string().trim().max(240).optional(),
});

const uuidSchema = z.string().uuid();

export async function claimPaymentAction(
  _prevState: SettlementActionState,
  formData: FormData,
): Promise<SettlementActionState> {
  const parsed = claimPaymentSchema.safeParse({
    groupId: formData.get("groupId"),
    toUserId: formData.get("toUserId"),
    amount: formData.get("amount"),
    note: formData.get("note") ?? undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid payment claim.",
    };
  }

  let amountMinor: number;
  try {
    amountMinor = parseLKRToMinor(parsed.data.amount);
  } catch (err) {
    return {
      status: "error",
      message: err instanceof Error ? err.message : "Invalid LKR amount.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("claim_payment", {
    p_group_id: parsed.data.groupId,
    p_to_user_id: parsed.data.toUserId,
    p_amount_lkr_minor: amountMinor,
    p_hangout_id: null,
    p_reference_note: parsed.data.note ?? null,
  });

  if (error) {
    return {
      status: "error",
      message: "Could not submit claim. Amount must not exceed your outstanding balance.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/balances");
  revalidatePath("/settlements");
  revalidatePath("/notifications");
  return {
    status: "success",
    message: "Payment claim sent. Your balance will update once confirmed.",
  };
}

export async function respondPaymentClaimAction(
  settlementId: string,
  decision: "confirmed" | "rejected",
): Promise<SettlementActionState> {
  if (!uuidSchema.safeParse(settlementId).success) {
    return { status: "error", message: "Invalid payment claim ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("respond_to_payment_claim", {
    p_settlement_id: settlementId,
    p_decision: decision,
    p_note: null,
  });

  if (error) {
    return {
      status: "error",
      message: "Only the creditor can confirm or reject a pending payment claim.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/balances");
  revalidatePath("/settlements");
  revalidatePath("/notifications");
  return {
    status: "success",
    message:
      decision === "confirmed"
        ? "Payment confirmed and balances updated."
        : "Payment claim rejected. Balance remains unchanged.",
  };
}

export async function cancelPaymentClaimAction(
  settlementId: string,
): Promise<SettlementActionState> {
  if (!uuidSchema.safeParse(settlementId).success) {
    return { status: "error", message: "Invalid payment claim ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("cancel_payment_claim", {
    p_settlement_id: settlementId,
  });

  if (error) {
    return { status: "error", message: "Could not cancel this payment claim." };
  }

  revalidatePath("/settlements");
  revalidatePath("/notifications");
  return { status: "success", message: "Payment claim cancelled." };
}

const claimFriendsPaymentSchema = z.object({
  hangoutId: z.string().uuid(),
  toUserId: z.string().uuid(),
  amount: z.string().trim().min(1, "Enter payment amount."),
  note: z.string().trim().max(240).optional(),
});

export async function claimFriendsHangoutPaymentAction(
  _prevState: SettlementActionState,
  formData: FormData,
): Promise<SettlementActionState> {
  const parsed = claimFriendsPaymentSchema.safeParse({
    hangoutId: formData.get("hangoutId"),
    toUserId: formData.get("toUserId"),
    amount: formData.get("amount"),
    note: formData.get("note") ?? undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid payment claim.",
    };
  }

  let amountMinor: number;
  try {
    amountMinor = parseLKRToMinor(parsed.data.amount);
  } catch (err) {
    return {
      status: "error",
      message: err instanceof Error ? err.message : "Invalid LKR amount.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("claim_friends_hangout_payment", {
    p_hangout_id: parsed.data.hangoutId,
    p_to_user_id: parsed.data.toUserId,
    p_amount_lkr_minor: amountMinor,
    p_reference_note: parsed.data.note ?? null,
  });

  if (error) {
    return {
      status: "error",
      message: "Could not submit claim. Amount must not exceed your outstanding hangout balance.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath(`/hangouts/${parsed.data.hangoutId}`);
  revalidatePath("/balances");
  revalidatePath("/settlements");
  revalidatePath("/notifications");
  return {
    status: "success",
    message: "Payment claim sent. Your balance will update once confirmed.",
  };
}

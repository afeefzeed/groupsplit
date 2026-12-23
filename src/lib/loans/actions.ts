"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parseLKRToMinor } from "@/lib/domain/money";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface LoanActionState {
  status: "idle" | "error" | "success";
  message?: string;
}

const uuidSchema = z.string().uuid("Invalid identifier.");

const createLoanSchema = z.object({
  friendId: z.string().uuid("Select an accepted friend."),
  direction: z.enum(["lent", "borrowed"]),
  amount: z.string().trim().min(1, "Enter loan amount in LKR."),
  description: z.string().trim().min(2, "Enter a short description.").max(160),
  loanDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date."),
  notes: z.string().trim().max(300).optional(),
});

export async function createLoanAction(
  _prevState: LoanActionState,
  formData: FormData,
): Promise<LoanActionState> {
  const parsed = createLoanSchema.safeParse({
    friendId: formData.get("friendId"),
    direction: formData.get("direction"),
    amount: formData.get("amount"),
    description: formData.get("description"),
    loanDate: formData.get("loanDate"),
    notes: formData.get("notes") ?? undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check loan details.",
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
  const { data, error } = await supabase.rpc("create_personal_loan", {
    p_friend_id: parsed.data.friendId,
    p_direction: parsed.data.direction,
    p_amount_lkr_minor: amountMinor,
    p_description: parsed.data.description,
    p_loan_date: parsed.data.loanDate,
    p_notes: parsed.data.notes ?? null,
  });

  if (error || typeof data !== "string") {
    const msg = error?.message ?? "";
    if (msg.includes("NOT_FRIENDS")) {
      return {
        status: "error",
        message: "Personal loans can only be recorded between accepted friends.",
      };
    }
    if (
      error?.code === "PGRST202" ||
      msg.toLowerCase().includes("could not find the function")
    ) {
      return {
        status: "error",
        message: "Personal Loans migration (0007_personal_loans.sql) has not been applied yet.",
      };
    }
    return { status: "error", message: "Could not record loan right now." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/loans");
  revalidatePath("/friends");
  revalidatePath("/notifications");
  redirect(`/loans/${data}`);
}

export async function respondToLoanAction(
  loanId: string,
  decision: "acknowledged" | "disputed",
  reason?: string,
): Promise<LoanActionState> {
  if (!uuidSchema.safeParse(loanId).success) {
    return { status: "error", message: "Invalid loan ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("respond_to_loan", {
    p_loan_id: loanId,
    p_decision: decision,
    p_reason: reason?.trim() || null,
  });

  if (error) {
    return {
      status: "error",
      message: "Only the other party can acknowledge or dispute this loan.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/loans");
  revalidatePath(`/loans/${loanId}`);
  revalidatePath("/notifications");
  return {
    status: "success",
    message:
      decision === "acknowledged"
        ? "Loan acknowledged and added to confirmed balances."
        : "Loan disputed. It will not count toward confirmed balances.",
  };
}

const repaymentSchema = z.object({
  loanId: z.string().uuid(),
  amount: z.string().trim().min(1, "Enter repayment amount."),
  note: z.string().trim().max(240).optional(),
});

export async function recordLoanRepaymentAction(
  _prevState: LoanActionState,
  formData: FormData,
): Promise<LoanActionState> {
  const parsed = repaymentSchema.safeParse({
    loanId: formData.get("loanId"),
    amount: formData.get("amount"),
    note: formData.get("note") ?? undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check repayment amount.",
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
  const { error } = await supabase.rpc("record_loan_repayment", {
    p_loan_id: parsed.data.loanId,
    p_amount_lkr_minor: amountMinor,
    p_reference_note: parsed.data.note ?? null,
  });

  if (error) {
    const msg = error.message ?? "";
    if (msg.includes("OVERPAYMENT_RESERVED")) {
      return {
        status: "error",
        message: "Amount exceeds remaining available balance (pending repayments are reserved).",
      };
    }
    return {
      status: "error",
      message: "Could not submit repayment. Ensure this loan is acknowledged and active.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/loans");
  revalidatePath(`/loans/${parsed.data.loanId}`);
  revalidatePath("/notifications");
  return {
    status: "success",
    message: "Repayment claimed. Your balance updates once the lender confirms.",
  };
}

export async function respondLoanRepaymentAction(
  repaymentId: string,
  loanId: string,
  decision: "confirmed" | "rejected",
): Promise<LoanActionState> {
  if (!uuidSchema.safeParse(repaymentId).success) {
    return { status: "error", message: "Invalid repayment ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("respond_loan_repayment", {
    p_repayment_id: repaymentId,
    p_decision: decision,
  });

  if (error) {
    return {
      status: "error",
      message: "Only the lender can confirm or reject a pending repayment.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/loans");
  revalidatePath(`/loans/${loanId}`);
  revalidatePath("/notifications");
  return {
    status: "success",
    message:
      decision === "confirmed"
        ? "Repayment confirmed and loan balance updated."
        : "Repayment rejected. Balance remains unchanged.",
  };
}

export async function cancelLoanRepaymentAction(
  repaymentId: string,
  loanId: string,
): Promise<LoanActionState> {
  if (!uuidSchema.safeParse(repaymentId).success) {
    return { status: "error", message: "Invalid repayment ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("cancel_loan_repayment", {
    p_repayment_id: repaymentId,
  });

  if (error) {
    return { status: "error", message: "Could not cancel this repayment claim." };
  }

  revalidatePath("/loans");
  revalidatePath(`/loans/${loanId}`);
  return {
    status: "success",
    message: "Repayment claim cancelled and capacity released.",
  };
}

export async function cancelPendingLoanAction(
  loanId: string,
): Promise<LoanActionState> {
  if (!uuidSchema.safeParse(loanId).success) {
    return { status: "error", message: "Invalid loan ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("cancel_pending_loan", {
    p_loan_id: loanId,
  });

  if (error) {
    return { status: "error", message: "Only the creator can cancel a pending loan." };
  }

  revalidatePath("/loans");
  revalidatePath(`/loans/${loanId}`);
  revalidatePath("/dashboard");
  return { status: "success", message: "Pending loan cancelled." };
}

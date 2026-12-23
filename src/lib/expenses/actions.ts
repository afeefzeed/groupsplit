"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseLKRToMinor } from "@/lib/domain/money";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface ExpenseActionState {
  status: "idle" | "error" | "success";
  message?: string;
}

const createExpenseSchema = z.object({
  hangoutId: z.string().uuid(),
  title: z.string().trim().min(2, "Expense title must be at least 2 characters.").max(120),
  amount: z.string().trim().min(1, "Enter an amount in LKR."),
  paidBy: z.string().uuid("Select who paid."),
  incurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date."),
  description: z.string().trim().max(300).optional(),
  participantIds: z.array(z.string().uuid()).min(1, "Select at least one participant."),
});

export async function createExpenseAction(
  _prevState: ExpenseActionState,
  formData: FormData,
): Promise<ExpenseActionState> {
  const participantIds = formData
    .getAll("participantIds")
    .map((v) => String(v))
    .filter(Boolean);

  const parsed = createExpenseSchema.safeParse({
    hangoutId: formData.get("hangoutId"),
    title: formData.get("title"),
    amount: formData.get("amount"),
    paidBy: formData.get("paidBy"),
    incurredOn: formData.get("incurredOn"),
    description: formData.get("description") ?? undefined,
    participantIds,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check expense details.",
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
  const { error } = await supabase.rpc("create_expense", {
    p_hangout_id: parsed.data.hangoutId,
    p_title: parsed.data.title,
    p_amount_lkr_minor: amountMinor,
    p_paid_by: parsed.data.paidBy,
    p_incurred_on: parsed.data.incurredOn,
    p_description: parsed.data.description ?? null,
    p_participant_ids: parsed.data.participantIds,
  });

  if (error) {
    return {
      status: "error",
      message: "Could not save expense. Ensure all selected participants are in this hangout.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath(`/hangouts/${parsed.data.hangoutId}`);
  revalidatePath("/balances");
  revalidatePath("/notifications");
  return { status: "success", message: "Expense added and split equally." };
}

export async function reverseExpenseAction(
  expenseId: string,
  hangoutId: string,
): Promise<ExpenseActionState> {
  if (!z.string().uuid().safeParse(expenseId).success) {
    return { status: "error", message: "Invalid expense ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("reverse_expense", {
    p_expense_id: expenseId,
  });

  if (error) {
    return {
      status: "error",
      message: "Only the payer or creator can reverse an active expense.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath(`/hangouts/${hangoutId}`);
  revalidatePath("/balances");
  revalidatePath("/notifications");
  return { status: "success", message: "Expense reversed and balances updated." };
}

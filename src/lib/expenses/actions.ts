"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { splitExpenseByWeightsMinor } from "@/lib/domain/custom-splits";
import { parseLKRToMinor } from "@/lib/domain/money";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getTodaySLDate } from "@/lib/utils/date";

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
  splitMethod: z.enum(["equal", "exact", "shares"]).default("equal"),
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
    splitMethod: String(formData.get("splitMethod") ?? "equal"),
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

  if (parsed.data.splitMethod === "equal") {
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
  } else {
    let customShares: Array<{ user_id: string; share_minor: number }> = [];

    if (parsed.data.splitMethod === "exact") {
      let sum = 0;
      for (const uid of parsed.data.participantIds) {
        const raw = String(formData.get(`exact_${uid}`) ?? "").trim();
        if (!raw) continue;
        let minor: number;
        try {
          minor = parseLKRToMinor(raw);
        } catch {
          return { status: "error", message: "Enter valid LKR amounts for each person." };
        }
        customShares.push({ user_id: uid, share_minor: minor });
        sum += minor;
      }

      if (customShares.length === 0) {
        return { status: "error", message: "Enter at least one exact amount." };
      }
      if (sum !== amountMinor) {
        return {
          status: "error",
          message: `Exact amounts must add up to LKR ${(amountMinor / 100).toFixed(2)} (currently LKR ${(sum / 100).toFixed(2)}).`,
        };
      }
    } else {
      const weights: Array<{ userId: string; weight: number }> = [];
      for (const uid of parsed.data.participantIds) {
        const raw = Number(String(formData.get(`weight_${uid}`) ?? "0").trim());
        if (Number.isFinite(raw) && raw > 0) {
          weights.push({ userId: uid, weight: raw });
        }
      }
      try {
        customShares = splitExpenseByWeightsMinor(amountMinor, weights).map((s) => ({
          user_id: s.userId,
          share_minor: s.shareMinor,
        }));
      } catch (err) {
        return {
          status: "error",
          message: err instanceof Error ? err.message : "Invalid share weights.",
        };
      }
    }

    const { error } = await supabase.rpc("create_expense_custom", {
      p_hangout_id: parsed.data.hangoutId,
      p_title: parsed.data.title,
      p_amount_lkr_minor: amountMinor,
      p_paid_by: parsed.data.paidBy,
      p_incurred_on: parsed.data.incurredOn,
      p_description: parsed.data.description ?? null,
      p_split_method: parsed.data.splitMethod,
      p_shares: customShares,
    });

    if (error) {
      return {
        status: "error",
        message: "Could not save custom split. Ensure all selected members are in this hangout.",
      };
    }
  }

  revalidatePath("/dashboard");
  revalidatePath(`/hangouts/${parsed.data.hangoutId}`);
  revalidatePath("/balances");
  revalidatePath("/groups");
  revalidatePath("/notifications");
  return {
    status: "success",
    message:
      parsed.data.splitMethod === "equal"
        ? "Expense added and split equally."
        : `Expense added (${parsed.data.splitMethod} split).`,
  };
}

export async function repeatExpenseAction(expenseId: string): Promise<ExpenseActionState> {
  if (!z.string().uuid().safeParse(expenseId).success) {
    return { status: "error", message: "Invalid expense ID." };
  }

  const supabase = await createSupabaseServerClient();
  const [{ data: expense }, { data: splits }] = await Promise.all([
    supabase
      .from("expenses")
      .select("id, hangout_id, group_id, title, description, amount_lkr_minor, paid_by, split_method")
      .eq("id", expenseId)
      .maybeSingle(),
    supabase
      .from("expense_splits")
      .select("user_id, share_lkr_minor")
      .eq("expense_id", expenseId),
  ]);

  if (!expense || !expense.hangout_id || !splits || splits.length === 0) {
    return { status: "error", message: "Could not repeat this expense." };
  }

  const today = getTodaySLDate();
  const { error } =
    expense.split_method === "equal"
      ? await supabase.rpc("create_expense", {
          p_hangout_id: expense.hangout_id,
          p_title: expense.title,
          p_amount_lkr_minor: Number(expense.amount_lkr_minor),
          p_paid_by: expense.paid_by,
          p_incurred_on: today,
          p_description: expense.description ?? null,
          p_participant_ids: splits.map((s) => s.user_id),
        })
      : await supabase.rpc("create_expense_custom", {
          p_hangout_id: expense.hangout_id,
          p_title: expense.title,
          p_amount_lkr_minor: Number(expense.amount_lkr_minor),
          p_paid_by: expense.paid_by,
          p_incurred_on: today,
          p_description: expense.description ?? null,
          p_split_method: expense.split_method,
          p_shares: splits.map((s) => ({
            user_id: s.user_id,
            share_minor: Number(s.share_lkr_minor),
          })),
        });

  if (error) {
    return { status: "error", message: "Could not repeat expense right now." };
  }

  revalidatePath("/dashboard");
  revalidatePath(`/hangouts/${expense.hangout_id}`);
  if (expense.group_id) revalidatePath(`/groups/${expense.group_id}`);
  revalidatePath("/balances");
  revalidatePath("/notifications");
  return { status: "success", message: `Added "${expense.title}" again for today.` };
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

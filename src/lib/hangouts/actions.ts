"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface HangoutActionState {
  status: "idle" | "error" | "success";
  message?: string;
}

const createHangoutSchema = z.object({
  groupId: z.string().uuid("Select a valid group."),
  title: z.string().trim().min(2, "Hangout name must be at least 2 characters.").max(100),
  description: z.string().trim().max(300).optional(),
  location: z.string().trim().max(120).optional(),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date."),
  participantIds: z.array(z.string().uuid()).min(1, "Select at least one participant."),
});

export async function createHangoutAction(
  _prevState: HangoutActionState,
  formData: FormData,
): Promise<HangoutActionState> {
  const participantIds = formData
    .getAll("participantIds")
    .map((v) => String(v))
    .filter(Boolean);

  const parsed = createHangoutSchema.safeParse({
    groupId: formData.get("groupId"),
    title: formData.get("title"),
    description: formData.get("description") ?? undefined,
    location: formData.get("location") ?? undefined,
    occurredOn: formData.get("occurredOn"),
    participantIds,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check hangout details.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_hangout", {
    p_group_id: parsed.data.groupId,
    p_title: parsed.data.title,
    p_description: parsed.data.description ?? null,
    p_occurred_on: parsed.data.occurredOn,
    p_location: parsed.data.location ?? null,
    p_participant_ids: parsed.data.participantIds,
  });

  if (error || typeof data !== "string") {
    return {
      status: "error",
      message: "Could not create hangout. Verify participants belong to the group.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/hangouts");
  revalidatePath(`/groups/${parsed.data.groupId}`);
  redirect(`/hangouts/${data}`);
}

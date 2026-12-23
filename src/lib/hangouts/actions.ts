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

const createFriendsHangoutSchema = z.object({
  title: z.string().trim().min(2, "Hangout name must be at least 2 characters.").max(100),
  description: z.string().trim().max(300).optional(),
  location: z.string().trim().max(120).optional(),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date."),
  friendIds: z.array(z.string().uuid()).min(1, "Select at least one accepted friend."),
});

export async function createFriendsHangoutAction(
  _prevState: HangoutActionState,
  formData: FormData,
): Promise<HangoutActionState> {
  const friendIds = formData
    .getAll("friendIds")
    .map((v) => String(v))
    .filter(Boolean);

  const parsed = createFriendsHangoutSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") ?? undefined,
    location: formData.get("location") ?? undefined,
    occurredOn: formData.get("occurredOn"),
    friendIds,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check friends hangout details.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_friends_hangout", {
    p_title: parsed.data.title,
    p_description: parsed.data.description ?? null,
    p_occurred_on: parsed.data.occurredOn,
    p_location: parsed.data.location ?? null,
    p_friend_ids: parsed.data.friendIds,
  });

  if (error || typeof data !== "string") {
    const msg = error?.message ?? "";
    if (msg.includes("NON_FRIEND_PARTICIPANT")) {
      return {
        status: "error",
        message: "Only accepted friends can be added to a friends hangout.",
      };
    }
    if (
      error?.code === "PGRST202" ||
      msg.toLowerCase().includes("could not find the function")
    ) {
      return {
        status: "error",
        message: "Friends Hangouts migration (0006_friends_hangouts.sql) is not applied yet.",
      };
    }
    return {
      status: "error",
      message: "Could not create friends hangout. Please try again.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/hangouts");
  revalidatePath("/notifications");
  redirect(`/hangouts/${data}`);
}

const updateHangoutSchema = z.object({
  hangoutId: z.string().uuid(),
  title: z.string().trim().min(2, "Hangout name must be at least 2 characters.").max(100),
  description: z.string().trim().max(300).optional(),
  location: z.string().trim().max(120).optional(),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date."),
});

export async function updateHangoutAction(
  _prevState: HangoutActionState,
  formData: FormData,
): Promise<HangoutActionState> {
  const parsed = updateHangoutSchema.safeParse({
    hangoutId: formData.get("hangoutId"),
    title: formData.get("title"),
    description: formData.get("description") ?? undefined,
    location: formData.get("location") ?? undefined,
    occurredOn: formData.get("occurredOn"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check hangout details.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("update_hangout", {
    p_hangout_id: parsed.data.hangoutId,
    p_title: parsed.data.title,
    p_description: parsed.data.description ?? null,
    p_occurred_on: parsed.data.occurredOn,
    p_location: parsed.data.location ?? null,
  });

  if (error) {
    return { status: "error", message: "Could not update hangout. Please try again." };
  }

  revalidatePath("/hangouts");
  revalidatePath(`/hangouts/${parsed.data.hangoutId}`);
  return { status: "success", message: "Hangout updated." };
}

export async function addHangoutParticipantAction(
  hangoutId: string,
  userId: string,
): Promise<HangoutActionState> {
  if (!z.string().uuid().safeParse(hangoutId).success || !z.string().uuid().safeParse(userId).success) {
    return { status: "error", message: "Invalid hangout or person identifier." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("add_hangout_participant", {
    p_hangout_id: hangoutId,
    p_user_id: userId,
  });

  if (error) {
    const msg = error.message ?? "";
    if (msg.includes("ALREADY_PARTICIPANT")) {
      return { status: "error", message: "Already in this hangout." };
    }
    if (msg.includes("NOT_IN_GROUP")) {
      return { status: "error", message: "Add this person to the group first." };
    }
    if (msg.includes("NOT_FRIENDS")) {
      return { status: "error", message: "Only accepted friends can be added." };
    }
    return { status: "error", message: "Could not add participant right now." };
  }

  revalidatePath(`/hangouts/${hangoutId}`);
  revalidatePath("/notifications");
  return { status: "success", message: "Participant added." };
}

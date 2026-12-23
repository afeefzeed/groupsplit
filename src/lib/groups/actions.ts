"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isSupabasePublicConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface GroupActionState {
  status: "idle" | "error" | "success";
  message?: string;
  groupId?: string;
}

const createGroupSchema = z.object({
  name: z.string().trim().min(2, "Group name must be at least 2 characters.").max(80),
  category: z.string().trim().min(2).max(40).default("Friends"),
  description: z.string().trim().max(240).optional(),
});

const updateGroupSchema = z.object({
  groupId: z.string().uuid(),
  name: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(40),
  description: z.string().trim().max(240).optional(),
});

const uuidSchema = z.string().uuid();

export async function createGroupAction(
  _prevState: GroupActionState,
  formData: FormData,
): Promise<GroupActionState> {
  if (!isSupabasePublicConfigured()) {
    return { status: "error", message: "Supabase is not configured." };
  }

  const parsed = createGroupSchema.safeParse({
    name: formData.get("name"),
    category: formData.get("category") ?? "Friends",
    description: formData.get("description") ?? undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid group details.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { status: "error", message: "Authentication required." };
  }

  const { data, error } = await supabase.rpc("create_group", {
    p_name: parsed.data.name,
    p_category: parsed.data.category,
    p_description: parsed.data.description ?? null,
  });

  if (error) {
    return { status: "error", message: "Could not create group. Please try again." };
  }

  const created = Array.isArray(data) ? data[0] : data;

  // Add any selected accepted friends immediately (no invite code needed)
  const rawFriendIds = formData
    .getAll("friendIds")
    .map((v) => String(v))
    .filter((v) => uuidSchema.safeParse(v).success);
  const uniqueFriendIds = [...new Set(rawFriendIds)];

  if (created && typeof created.id === "string" && uniqueFriendIds.length > 0) {
    await Promise.all(
      uniqueFriendIds.map((friendId) =>
        supabase.rpc("add_friend_to_group", {
          p_group_id: created.id,
          p_friend_user_id: friendId,
        }),
      ),
    );
  }

  revalidatePath("/dashboard");
  revalidatePath("/groups");
  revalidatePath("/notifications");

  if (created && typeof created.id === "string") {
    redirect(`/groups/${created.id}`);
  }

  return { status: "success", message: "Group created." };
}

export async function updateGroupAction(
  _prevState: GroupActionState,
  formData: FormData,
): Promise<GroupActionState> {
  const parsed = updateGroupSchema.safeParse({
    groupId: formData.get("groupId"),
    name: formData.get("name"),
    category: formData.get("category"),
    description: formData.get("description") ?? undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid group details.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("groups")
    .update({
      name: parsed.data.name,
      category: parsed.data.category,
      description: parsed.data.description || null,
    })
    .eq("id", parsed.data.groupId);

  if (error) {
    return { status: "error", message: "Only group administrators can edit group details." };
  }

  revalidatePath(`/groups/${parsed.data.groupId}`);
  revalidatePath(`/groups/${parsed.data.groupId}/settings`);
  revalidatePath("/groups");
  return { status: "success", message: "Group details updated." };
}

export async function transferOwnershipAction(
  groupId: string,
  newAdminUserId: string,
): Promise<GroupActionState> {
  if (!uuidSchema.safeParse(groupId).success || !uuidSchema.safeParse(newAdminUserId).success) {
    return { status: "error", message: "Invalid member or group identifier." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("transfer_group_ownership", {
    p_group_id: groupId,
    p_new_admin_user_id: newAdminUserId,
  });

  if (error) {
    return { status: "error", message: "Could not transfer ownership. Ensure you are an admin." };
  }

  revalidatePath(`/groups/${groupId}`);
  revalidatePath(`/groups/${groupId}/settings`);
  return { status: "success", message: "Ownership transferred." };
}

export async function removeGroupMemberAction(
  groupId: string,
  memberUserId: string,
): Promise<GroupActionState> {
  if (!uuidSchema.safeParse(groupId).success || !uuidSchema.safeParse(memberUserId).success) {
    return { status: "error", message: "Invalid member or group identifier." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("group_members")
    .delete()
    .eq("group_id", groupId)
    .eq("user_id", memberUserId);

  if (error) {
    return {
      status: "error",
      message: "Could not remove member. A group must always have at least one administrator.",
    };
  }

  revalidatePath(`/groups/${groupId}`);
  revalidatePath(`/groups/${groupId}/settings`);
  revalidatePath("/groups");
  return { status: "success", message: "Member removed." };
}

export async function leaveGroupAction(
  groupId: string,
): Promise<GroupActionState> {
  if (!uuidSchema.safeParse(groupId).success) {
    return { status: "error", message: "Invalid group identifier." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("leave_group", {
    p_group_id: groupId,
  });

  if (error) {
    const msg = error.message ?? "";
    if (msg.includes("SOLE_ADMIN")) {
      return { status: "error", message: "Transfer admin ownership before leaving this group." };
    }
    if (msg.includes("PENDING_SETTLEMENTS")) {
      return { status: "error", message: "Clear pending payment claims in this group first." };
    }
    if (msg.includes("UNSETTLED_BALANCES")) {
      return { status: "error", message: "Your balance in this group must be LKR 0.00 to leave." };
    }
    return { status: "error", message: "Could not leave group right now." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/groups");
  revalidatePath("/balances");
  redirect("/groups");
}

export async function deleteGroupAction(
  _prevState: GroupActionState,
  formData: FormData,
): Promise<GroupActionState> {
  const groupId = String(formData.get("groupId") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "").trim();

  if (!uuidSchema.safeParse(groupId).success) {
    return { status: "error", message: "Invalid group identifier." };
  }
  if (confirmation !== "DELETE") {
    return { status: "error", message: "Type DELETE exactly to confirm." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("delete_group", {
    p_group_id: groupId,
    p_confirmation: "DELETE",
  });

  if (error) {
    const msg = error.message ?? "";
    if (msg.includes("ADMIN_ONLY")) {
      return { status: "error", message: "Only group administrators can delete this group." };
    }
    if (msg.includes("PENDING_SETTLEMENTS")) {
      return { status: "error", message: "Clear all pending payment claims in this group first." };
    }
    if (msg.includes("UNSETTLED_BALANCES")) {
      return { status: "error", message: "Every member balance must be LKR 0.00 before deleting." };
    }
    return { status: "error", message: "Could not delete group right now." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/groups");
  revalidatePath("/hangouts");
  revalidatePath("/balances");
  revalidatePath("/notifications");
  redirect("/groups");
}

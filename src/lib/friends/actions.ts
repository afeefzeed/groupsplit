"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface FriendActionState {
  status: "idle" | "error" | "success";
  message?: string;
}

export interface FriendSearchResult {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  friendship_id: string | null;
  friendship_status: "none" | "pending" | "accepted" | "rejected" | "cancelled" | "removed";
  is_incoming: boolean;
}

export interface FriendListItem {
  friendship_id: string;
  friend_user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  status: "pending" | "accepted";
  requested_by: string;
  is_incoming: boolean;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
}

const uuidSchema = z.string().uuid("Invalid identifier.");
const searchQuerySchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/^@+/, ""))
  .refine((v) => v.length >= 2, {
    message: "Enter at least 2 characters of a username.",
  })
  .refine((v) => v.length <= 32, {
    message: "Search query is too long.",
  });

export async function searchUsersByUsernameAction(
  query: string,
): Promise<{ results: FriendSearchResult[]; error?: string }> {
  const parsed = searchQuerySchema.safeParse(query);
  if (!parsed.success) {
    return {
      results: [],
      error: parsed.error.issues[0]?.message ?? "Enter at least 2 characters.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("search_users_by_username", {
    p_query: parsed.data,
  });

  if (error) {
    if (
      error.code === "PGRST202" ||
      error.message?.toLowerCase().includes("could not find the function")
    ) {
      return {
        results: [],
        error: "Friends migration (0005_friends_system.sql) has not been applied to Supabase yet.",
      };
    }
    return { results: [], error: "Could not search users right now. Please try again." };
  }

  return { results: (data ?? []) as FriendSearchResult[] };
}

export async function sendFriendRequestAction(
  targetUserId: string,
): Promise<FriendActionState> {
  if (!uuidSchema.safeParse(targetUserId).success) {
    return { status: "error", message: "Invalid user selected." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("send_friend_request", {
    p_target_user_id: targetUserId,
  });

  if (error) {
    const msg = error.message ?? "";
    if (msg.includes("ALREADY_FRIENDS")) {
      return { status: "error", message: "You are already friends with this user." };
    }
    if (msg.includes("REQUEST_EXISTS")) {
      return { status: "error", message: "A friend request is already pending." };
    }
    if (msg.toLowerCase().includes("yourself")) {
      return { status: "error", message: "You cannot send a friend request to yourself." };
    }
    return { status: "error", message: "Could not send friend request right now." };
  }

  revalidatePath("/friends");
  revalidatePath("/notifications");
  return { status: "success", message: "Friend request sent." };
}

export async function respondFriendRequestAction(
  friendshipId: string,
  decision: "accepted" | "rejected",
): Promise<FriendActionState> {
  if (!uuidSchema.safeParse(friendshipId).success) {
    return { status: "error", message: "Invalid friend request." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("respond_friend_request", {
    p_friendship_id: friendshipId,
    p_decision: decision,
  });

  if (error) {
    return {
      status: "error",
      message: "Could not update this friend request. Only the recipient can respond.",
    };
  }

  revalidatePath("/friends");
  revalidatePath("/notifications");
  return {
    status: "success",
    message:
      decision === "accepted"
        ? "Friend request accepted."
        : "Friend request rejected.",
  };
}

export async function cancelFriendRequestAction(
  friendshipId: string,
): Promise<FriendActionState> {
  if (!uuidSchema.safeParse(friendshipId).success) {
    return { status: "error", message: "Invalid friend request." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("cancel_friend_request", {
    p_friendship_id: friendshipId,
  });

  if (error) {
    return { status: "error", message: "Could not cancel this friend request." };
  }

  revalidatePath("/friends");
  return { status: "success", message: "Friend request cancelled." };
}

export async function removeFriendAction(
  friendshipId: string,
): Promise<FriendActionState> {
  if (!uuidSchema.safeParse(friendshipId).success) {
    return { status: "error", message: "Invalid friendship." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("remove_friend", {
    p_friendship_id: friendshipId,
  });

  if (error) {
    return { status: "error", message: "Could not remove friend right now." };
  }

  revalidatePath("/friends");
  return {
    status: "success",
    message: "Friend removed. Past hangouts, expenses, and records remain preserved.",
  };
}

"use server";

import { z } from "zod";
import { inviteCodeSchema } from "@/lib/auth/invite-code";
import { checkInviteJoinRateLimit } from "@/lib/auth/rate-limit";
import { isSupabasePublicConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const uuidSchema = z.string().uuid("Invalid group identifier.");

export interface InviteCodeActionResult {
  status: "success" | "error";
  inviteCode?: string;
  groupId?: string;
  message?: string;
}

const NOT_CONFIGURED =
  "Supabase is not configured. Add credentials to .env.local to manage groups.";

/**
 * Admin-only: retrieves the current invitation code for a group.
 * Enforced both by session verification here and `is_group_admin()` inside PostgreSQL.
 */
export async function getGroupInviteCodeAction(
  groupId: string,
): Promise<InviteCodeActionResult> {
  if (!isSupabasePublicConfigured()) {
    return { status: "error", message: NOT_CONFIGURED };
  }

  const parsedId = uuidSchema.safeParse(groupId);
  if (!parsedId.success) {
    return { status: "error", message: "Invalid group identifier." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { status: "error", message: "Authentication required." };
  }

  const { data, error } = await supabase.rpc("get_group_invite_code", {
    p_group_id: parsedId.data,
  });

  if (error || typeof data !== "string") {
    return {
      status: "error",
      message: "Only group administrators can view the invitation code.",
    };
  }

  return { status: "success", inviteCode: data };
}

/**
 * Admin-only: rotates a group's invitation code using a CSPRNG code,
 * immediately invalidating the previous code.
 */
export async function rotateGroupInviteCodeAction(
  groupId: string,
): Promise<InviteCodeActionResult> {
  if (!isSupabasePublicConfigured()) {
    return { status: "error", message: NOT_CONFIGURED };
  }

  const parsedId = uuidSchema.safeParse(groupId);
  if (!parsedId.success) {
    return { status: "error", message: "Invalid group identifier." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { status: "error", message: "Authentication required." };
  }

  const { data, error } = await supabase.rpc("rotate_group_invite_code", {
    p_group_id: parsedId.data,
  });

  if (error || typeof data !== "string") {
    return {
      status: "error",
      message: "Only group administrators can rotate the invitation code.",
    };
  }

  return {
    status: "success",
    inviteCode: data,
    message: "Invitation code updated.",
  };
}

/**
 * Available to any authenticated user with a valid invitation code.
 * Rate-limited per user to slow down brute-force code guessing.
 */
export async function joinGroupByInviteCodeAction(
  rawCode: string,
): Promise<InviteCodeActionResult> {
  if (!isSupabasePublicConfigured()) {
    return { status: "error", message: NOT_CONFIGURED };
  }

  const parsedCode = inviteCodeSchema.safeParse(rawCode);
  if (!parsedCode.success) {
    return {
      status: "error",
      message: "Invalid invitation code.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { status: "error", message: "Authentication required." };
  }

  const rateCheck = checkInviteJoinRateLimit(user.id);
  if (!rateCheck.allowed) {
    return {
      status: "error",
      message: "Too many join attempts. Please wait a minute and try again.",
    };
  }

  const { data, error } = await supabase.rpc("join_group_by_invite_code", {
    code: parsedCode.data,
  });

  if (error || typeof data !== "string") {
    return { status: "error", message: "Invalid invitation code." };
  }

  return {
    status: "success",
    groupId: data,
    message: "Joined group successfully.",
  };
}

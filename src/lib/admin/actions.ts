"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface AdminActionState {
  status: "idle" | "error" | "success";
  message?: string;
}

const uuidSchema = z.string().uuid();

const appSettingsSchema = z.object({
  announcementText: z.string().trim().max(240, "Max 240 characters."),
  announcementEnabled: z.boolean(),
  registrationsEnabled: z.boolean(),
  maintenanceMode: z.boolean(),
});

export async function updateAppSettingsAction(
  _prevState: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const parsed = appSettingsSchema.safeParse({
    announcementText: String(formData.get("announcementText") ?? ""),
    announcementEnabled: formData.get("announcementEnabled") === "on",
    registrationsEnabled: formData.get("registrationsEnabled") === "on",
    maintenanceMode: formData.get("maintenanceMode") === "on",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid settings.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("update_app_settings", {
    p_announcement_text: parsed.data.announcementText,
    p_announcement_enabled: parsed.data.announcementEnabled,
    p_registrations_enabled: parsed.data.registrationsEnabled,
    p_maintenance_mode: parsed.data.maintenanceMode,
  });

  if (error) {
    return {
      status: "error",
      message: "Access denied or could not save settings.",
    };
  }

  revalidatePath("/admin");
  revalidatePath("/", "layout");
  return { status: "success", message: "App settings saved." };
}

export async function setUserSuspendedAction(
  userId: string,
  suspended: boolean,
): Promise<AdminActionState> {
  if (!uuidSchema.safeParse(userId).success) {
    return { status: "error", message: "Invalid user ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_user_suspended", {
    p_user_id: userId,
    p_suspended: suspended,
  });

  if (error) {
    return {
      status: "error",
      message: "Could not update user status.",
    };
  }

  revalidatePath("/admin");
  return {
    status: "success",
    message: suspended ? "Account suspended." : "Account restored.",
  };
}

export async function resolveFeedbackAction(
  feedbackId: string,
  status: "open" | "resolved",
): Promise<AdminActionState> {
  if (!uuidSchema.safeParse(feedbackId).success) {
    return { status: "error", message: "Invalid feedback ID." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("resolve_feedback", {
    p_feedback_id: feedbackId,
    p_status: status,
  });

  if (error) {
    return { status: "error", message: "Could not update feedback status." };
  }

  revalidatePath("/admin");
  return { status: "success", message: "Feedback updated." };
}

const feedbackSchema = z.object({
  category: z.enum(["bug", "feedback", "feature"]),
  message: z.string().trim().min(5, "Write at least 5 characters.").max(600, "Max 600 characters."),
});

export async function submitFeedbackAction(
  _prevState: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const parsed = feedbackSchema.safeParse({
    category: formData.get("category"),
    message: formData.get("message"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check your message.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("submit_feedback", {
    p_category: parsed.data.category,
    p_message: parsed.data.message,
  });

  if (error) {
    return { status: "error", message: "Could not send feedback right now." };
  }

  revalidatePath("/admin");
  return { status: "success", message: "Thanks! Your feedback was sent to the owner." };
}

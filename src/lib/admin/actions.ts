"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface AdminActionState {
  status: "idle" | "error" | "success";
  message?: string;
}

const appSettingsSchema = z.object({
  announcementText: z.string().trim().max(240, "Max 240 characters."),
  announcementEnabled: z.boolean(),
  registrationsEnabled: z.boolean(),
});

export async function updateAppSettingsAction(
  _prevState: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const parsed = appSettingsSchema.safeParse({
    announcementText: String(formData.get("announcementText") ?? ""),
    announcementEnabled: formData.get("announcementEnabled") === "on",
    registrationsEnabled: formData.get("registrationsEnabled") === "on",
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
  });

  if (error) {
    return {
      status: "error",
      message: "Access denied or could not save settings.",
    };
  }

  revalidatePath("/admin");
  revalidatePath("/dashboard");
  return { status: "success", message: "App settings saved." };
}

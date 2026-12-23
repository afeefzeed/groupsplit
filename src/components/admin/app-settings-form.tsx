"use client";

import { useActionState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/select";
import { updateAppSettingsAction, type AdminActionState } from "@/lib/admin/actions";

const initialState: AdminActionState = { status: "idle" };

export function AppSettingsForm({
  announcementText,
  announcementEnabled,
  registrationsEnabled,
  maintenanceMode,
}: {
  announcementText: string;
  announcementEnabled: boolean;
  registrationsEnabled: boolean;
  maintenanceMode: boolean;
}) {
  const [state, formAction, isPending] = useActionState(
    updateAppSettingsAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{state.message}</p>
        </div>
      ) : null}

      {state.status === "success" && state.message ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-positive/25 bg-positive-soft p-3 text-xs font-medium text-positive"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{state.message}</p>
        </div>
      ) : null}

      <Textarea
        name="announcementText"
        label="Global announcement banner"
        defaultValue={announcementText}
        placeholder="e.g., Scheduled maintenance tonight at 11 PM"
        maxLength={240}
        disabled={isPending}
      />

      <div className="space-y-2.5">
        <label className="flex min-h-11 items-center gap-3 rounded-xl border border-border bg-surface-muted/40 px-3.5 py-2 cursor-pointer">
          <input
            type="checkbox"
            name="announcementEnabled"
            defaultChecked={announcementEnabled}
            className="h-4 w-4 accent-[var(--brand)] rounded"
          />
          <span className="text-sm font-medium text-foreground">
            Show announcement banner
          </span>
        </label>

        <label className="flex min-h-11 items-center gap-3 rounded-xl border border-border bg-surface-muted/40 px-3.5 py-2 cursor-pointer">
          <input
            type="checkbox"
            name="registrationsEnabled"
            defaultChecked={registrationsEnabled}
            className="h-4 w-4 accent-[var(--brand)] rounded"
          />
          <span className="text-sm font-medium text-foreground">
            Allow new registrations
          </span>
        </label>

        <label className="flex min-h-11 items-center gap-3 rounded-xl border border-negative/25 bg-negative-soft/40 px-3.5 py-2 cursor-pointer">
          <input
            type="checkbox"
            name="maintenanceMode"
            defaultChecked={maintenanceMode}
            className="h-4 w-4 accent-[var(--negative)] rounded"
          />
          <span className="text-sm font-medium text-foreground">
            Maintenance mode (locks app for non-owners)
          </span>
        </label>
      </div>

      <Button type="submit" variant="primary" fullWidth className="sm:w-auto" disabled={isPending}>
        {isPending ? "Saving..." : "Save app settings"}
      </Button>
    </form>
  );
}

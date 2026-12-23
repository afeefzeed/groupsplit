"use client";

import { useActionState } from "react";
import { AlertCircle, CheckCircle2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { registerAction, type ActionState } from "@/lib/auth/actions";

const initialState: ActionState = { status: "idle" };

export function RegisterForm({ isConfigured }: { isConfigured: boolean }) {
  const [state, formAction, isPending] = useActionState(
    registerAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      {!isConfigured ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning-soft p-3 text-xs text-warning leading-relaxed"
        >
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <p>
            Supabase credentials are not configured in <code>.env.local</code>{" "}
            yet. Registration will activate once database credentials are added.
          </p>
        </div>
      ) : null}

      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative leading-relaxed"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{state.message}</p>
        </div>
      ) : null}

      {state.status === "success" && state.message ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-positive/25 bg-positive-soft p-3 text-xs font-medium text-positive leading-relaxed"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{state.message}</p>
        </div>
      ) : null}

      <Input
        name="displayName"
        label="Display name"
        placeholder="e.g., Kavindu Perera"
        autoComplete="name"
        required
        error={state.fieldErrors?.displayName}
        disabled={!isConfigured || isPending}
      />

      <Input
        name="username"
        label="Unique username"
        placeholder="e.g., kavindu.p"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        helperText="3–24 characters: lowercase letters, numbers, dots, underscores, or hyphens."
        required
        error={state.fieldErrors?.username}
        disabled={!isConfigured || isPending}
      />

      <Input
        name="pin"
        label="Create your PIN"
        type="password"
        inputMode="numeric"
        pattern="[0-9]{4,6}"
        maxLength={6}
        placeholder="4–6 digits"
        autoComplete="new-password"
        helperText="Only you choose your PIN. Group admins can never view or set it."
        required
        error={state.fieldErrors?.pin}
        disabled={!isConfigured || isPending}
      />

      <Input
        name="confirmPin"
        label="Confirm PIN"
        type="password"
        inputMode="numeric"
        pattern="[0-9]{4,6}"
        maxLength={6}
        placeholder="Re-enter your PIN"
        autoComplete="new-password"
        required
        error={state.fieldErrors?.confirmPin}
        disabled={!isConfigured || isPending}
      />

      <Button
        type="submit"
        variant="primary"
        size="lg"
        fullWidth
        disabled={!isConfigured || isPending}
      >
        {isPending ? "Creating account..." : "Create account"}
      </Button>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setupPinAction, type ActionState } from "@/lib/auth/actions";

const initialState: ActionState = { status: "idle" };

export function SetupPinForm({ nextPath = "/dashboard" }: { nextPath?: string }) {
  const [state, formAction, isPending] = useActionState(
    setupPinAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={nextPath} />

      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative leading-relaxed"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{state.message}</p>
        </div>
      ) : null}

      <Input
        name="pin"
        label="Create your GroupSplit PIN"
        type="password"
        inputMode="numeric"
        pattern="[0-9]{4,6}"
        maxLength={6}
        placeholder="4–6 digits"
        autoComplete="new-password"
        helperText="Choose a unique 4–6 digit PIN (avoid patterns like 1234 or 0000)."
        required
        error={state.fieldErrors?.pin}
        disabled={isPending}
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
        disabled={isPending}
      />

      <Button
        type="submit"
        variant="primary"
        size="lg"
        fullWidth
        disabled={isPending}
      >
        {isPending ? "Saving PIN..." : "Save PIN & continue"}
      </Button>
    </form>
  );
}

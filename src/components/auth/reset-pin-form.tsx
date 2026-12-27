"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { PinInput } from "@/components/auth/pin-input";
import { Button, buttonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  resetPinWithRecoveryCodeAction,
  type ResetPinState,
} from "@/lib/auth/recovery-actions";

const initialState: ResetPinState = { status: "idle" };

export function ResetPinForm() {
  const [username, setUsername] = useState("");
  const [state, formAction, isPending] = useActionState(
    resetPinWithRecoveryCodeAction,
    initialState,
  );

  if (state.status === "success") {
    return (
      <div className="space-y-4">
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-positive/25 bg-positive-soft p-3.5 text-xs font-medium text-positive leading-relaxed"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{state.message}</p>
        </div>
        <Link
          href="/login"
          className={buttonClasses({ variant: "primary", size: "lg", fullWidth: true })}
        >
          Sign in with new PIN
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{state.message}</p>
        </div>
      ) : null}

      <Input
        name="username"
        label="Username"
        placeholder="e.g., afeef"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required
        disabled={isPending}
      />

      <Input
        name="recoveryCode"
        label="One-time recovery code"
        placeholder="XXXX-XXXX"
        autoComplete="off"
        autoCapitalize="characters"
        required
        disabled={isPending}
      />

      <PinInput
        name="newPin"
        label="New PIN"
        placeholder="4–6 digits"
        autoComplete="new-password"
        required
        disabled={isPending}
      />

      <PinInput
        name="confirmPin"
        label="Confirm new PIN"
        placeholder="Re-enter new PIN"
        autoComplete="new-password"
        required
        disabled={isPending}
      />

      <Button type="submit" variant="primary" size="lg" fullWidth disabled={isPending}>
        {isPending ? "Resetting PIN..." : "Reset PIN"}
      </Button>
    </form>
  );
}

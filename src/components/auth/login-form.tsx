"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AlertCircle, ShieldAlert } from "lucide-react";
import { PinInput } from "@/components/auth/pin-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { loginAction, type ActionState } from "@/lib/auth/actions";

const initialState: ActionState = { status: "idle" };

export function LoginForm({
  nextPath = "/dashboard",
  isConfigured,
}: {
  nextPath?: string;
  isConfigured: boolean;
}) {
  const [username, setUsername] = useState("");
  const [state, formAction, isPending] = useActionState(
    loginAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={nextPath} />

      {!isConfigured ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning-soft p-3 text-xs text-warning leading-relaxed"
        >
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <p>
            Supabase credentials are not configured in <code>.env.local</code>{" "}
            yet. Protected routes remain locked until authentication is
            connected.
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

      <Input
        name="username"
        label="Username"
        placeholder="e.g., afeef"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required
        disabled={!isConfigured || isPending}
      />

      <PinInput
        name="pin"
        label="PIN"
        labelRight={
          <Link
            href="/forgot-pin"
            className="text-xs font-medium text-brand hover:underline"
          >
            Forgot your PIN?
          </Link>
        }
        placeholder="4–6 digit PIN"
        autoComplete="current-password"
        required
        disabled={!isConfigured || isPending}
      />

      <Button
        type="submit"
        variant="primary"
        size="lg"
        fullWidth
        disabled={!isConfigured || isPending}
      >
        {isPending ? "Signing in..." : "Sign in"}
      </Button>
    </form>
  );
}

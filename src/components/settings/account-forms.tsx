"use client";

import { useActionState } from "react";
import { AlertCircle, CheckCircle2, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  changePinAction,
  logoutAction,
  updateProfileAction,
  type ActionState,
} from "@/lib/auth/actions";

const initialState: ActionState = { status: "idle" };

function FeedbackBanner({ state }: { state: ActionState }) {
  if (state.status === "idle" || !state.message) return null;

  const isError = state.status === "error";
  return (
    <div
      role={isError ? "alert" : "status"}
      className={
        isError
          ? "flex items-start gap-2 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative"
          : "flex items-start gap-2 rounded-xl border border-positive/25 bg-positive-soft p-3 text-xs font-medium text-positive"
      }
    >
      {isError ? (
        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
      ) : (
        <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
      )}
      <p>{state.message}</p>
    </div>
  );
}

export function UpdateProfileForm({
  displayName,
  username,
}: {
  displayName: string;
  username: string;
}) {
  const [state, formAction, isPending] = useActionState(
    updateProfileAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <FeedbackBanner state={state} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          name="displayName"
          label="Display name"
          defaultValue={displayName}
          required
          error={state.fieldErrors?.displayName}
          disabled={isPending}
        />
        <Input
          label="Username"
          value={`@${username}`}
          readOnly
          disabled
          helperText="Your unique account handle across all groups."
        />
      </div>
      <Button
        type="submit"
        variant="primary"
        fullWidth
        className="sm:w-auto"
        disabled={isPending}
      >
        {isPending ? "Saving..." : "Save profile"}
      </Button>
    </form>
  );
}

export function ChangePinForm() {
  const [state, formAction, isPending] = useActionState(
    changePinAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <FeedbackBanner state={state} />
      <Input
        name="currentPin"
        label="Current PIN"
        type="password"
        inputMode="numeric"
        pattern="[0-9]{4,6}"
        maxLength={6}
        placeholder="Enter current PIN"
        autoComplete="current-password"
        required
        error={state.fieldErrors?.currentPin}
        disabled={isPending}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          name="newPin"
          label="New PIN"
          type="password"
          inputMode="numeric"
          pattern="[0-9]{4,6}"
          maxLength={6}
          placeholder="4–6 digits"
          autoComplete="new-password"
          required
          error={state.fieldErrors?.newPin}
          disabled={isPending}
        />
        <Input
          name="confirmNewPin"
          label="Confirm new PIN"
          type="password"
          inputMode="numeric"
          pattern="[0-9]{4,6}"
          maxLength={6}
          placeholder="Re-enter new PIN"
          autoComplete="new-password"
          required
          error={state.fieldErrors?.confirmNewPin}
          disabled={isPending}
        />
      </div>
      <Button
        type="submit"
        variant="outline"
        fullWidth
        className="sm:w-auto"
        disabled={isPending}
      >
        {isPending ? "Updating PIN..." : "Update PIN"}
      </Button>
    </form>
  );
}

export function SignOutButton({ fullWidth = false }: { fullWidth?: boolean }) {
  return (
    <form action={logoutAction} className={fullWidth ? "w-full" : "inline-block"}>
      <Button
        type="submit"
        variant="danger"
        fullWidth={fullWidth}
        className="justify-center"
      >
        <LogOut className="h-4 w-4" />
        Sign out
      </Button>
    </form>
  );
}

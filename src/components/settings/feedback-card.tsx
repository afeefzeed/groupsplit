"use client";

import { useActionState, useEffect, useRef } from "react";
import { AlertCircle, CheckCircle2, MessageSquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, Textarea } from "@/components/ui/select";
import { submitFeedbackAction, type AdminActionState } from "@/lib/admin/actions";

const initialState: AdminActionState = { status: "idle" };

export function FeedbackCard() {
  const [state, formAction, isPending] = useActionState(
    submitFeedbackAction,
    initialState,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "success") {
      formRef.current?.reset();
    }
  }, [state.status]);

  return (
    <Card padding="md" className="space-y-4">
      <CardHeader className="mb-0">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-soft-foreground">
            <MessageSquarePlus className="h-[18px] w-[18px]" />
          </span>
          <div>
            <CardTitle>Feedback & Bug Report</CardTitle>
            <CardDescription>
              Found an issue or have an idea? Send it directly to the owner.
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <form ref={formRef} action={formAction} className="space-y-3.5">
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

        <Select
          name="category"
          label="Type"
          defaultValue="feedback"
          disabled={isPending}
        >
          <option value="feedback">General feedback</option>
          <option value="bug">Report a bug</option>
          <option value="feature">Feature request</option>
        </Select>

        <Textarea
          name="message"
          label="Message"
          placeholder="Tell us what happened or what we should improve..."
          minLength={5}
          maxLength={600}
          required
          disabled={isPending}
        />

        <Button
          type="submit"
          variant="secondary"
          fullWidth
          className="min-h-11 sm:w-auto"
          disabled={isPending}
        >
          {isPending ? "Sending..." : "Send feedback"}
        </Button>
      </form>
    </Card>
  );
}

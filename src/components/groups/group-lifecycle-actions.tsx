"use client";

import { useActionState, useState, useTransition } from "react";
import { AlertCircle, LogOut, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import {
  deleteGroupAction,
  leaveGroupAction,
  type GroupActionState,
} from "@/lib/groups/actions";

const initialState: GroupActionState = { status: "idle" };

export function LeaveGroupButton({ groupId }: { groupId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const handleLeave = () => {
    setError(null);
    startTransition(async () => {
      const res = await leaveGroupAction(groupId);
      if (res?.status === "error") {
        setError(res.message ?? "Could not leave group.");
        setConfirming(false);
      }
    });
  };

  if (confirming) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="danger" className="min-h-11" disabled={pending} onClick={handleLeave}>
          {pending ? "Leaving..." : "Confirm leave"}
        </Button>
        <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={pending} onClick={() => setConfirming(false)}>
          Cancel
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => setConfirming(true)}>
        <LogOut className="h-4 w-4" />
        Leave group
      </Button>
      {error ? <p role="alert" className="text-xs text-negative">{error}</p> : null}
    </div>
  );
}

export function DeleteGroupCard({
  groupId,
  groupName,
}: {
  groupId: string;
  groupName: string;
}) {
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [state, formAction, isPending] = useActionState(
    deleteGroupAction,
    initialState,
  );

  return (
    <>
      <Card padding="md" className="space-y-3 border-negative/25">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Delete group</CardTitle>
            <CardDescription>
              Allowed only when every balance is LKR 0.00 and no claims are pending.
            </CardDescription>
          </div>
        </CardHeader>
        <Button
          type="button"
          variant="danger"
          fullWidth
          className="sm:w-auto"
          onClick={() => {
            setConfirmText("");
            setOpen(true);
          }}
        >
          <Trash2 className="h-4 w-4" />
          Delete group
        </Button>
      </Card>

      <Sheet
        open={open}
        onClose={() => {
          if (!isPending) setOpen(false);
        }}
        title={`Delete "${groupName}"?`}
        description="This permanently removes the group and notifies all members."
      >
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="groupId" value={groupId} />
          {state.status === "error" && state.message ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <p>{state.message}</p>
            </div>
          ) : null}
          <Input
            name="confirmation"
            label='Type "DELETE" to confirm'
            placeholder="DELETE"
            autoComplete="off"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            required
            disabled={isPending}
          />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" fullWidth className="sm:w-auto" disabled={isPending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="danger"
              fullWidth
              className="sm:w-auto"
              disabled={isPending || confirmText.trim() !== "DELETE"}
            >
              <Trash2 className="h-4 w-4" />
              {isPending ? "Deleting..." : "Permanently delete"}
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}

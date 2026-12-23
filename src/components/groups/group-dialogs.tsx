"use client";

import { useActionState, useState } from "react";
import { AlertCircle, CheckCircle2, Plus, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Textarea } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { createGroupAction, type GroupActionState } from "@/lib/groups/actions";
import {
  joinGroupByInviteCodeAction,
  type InviteCodeActionResult,
} from "@/lib/groups/invite-actions";
import { useRouter } from "next/navigation";

const initialGroupState: GroupActionState = { status: "idle" };

export function CreateGroupSheetButton({
  fullWidth = false,
}: {
  fullWidth?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, isPending] = useActionState(
    createGroupAction,
    initialGroupState,
  );

  return (
    <>
      <Button
        variant="primary"
        fullWidth={fullWidth}
        onClick={() => setOpen(true)}
      >
        <Plus className="h-4 w-4" />
        Create group
      </Button>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Create group"
        description="You will automatically become the group administrator."
      >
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

          <Input
            name="name"
            label="Group name"
            placeholder="e.g., Galle Road Trip"
            required
            disabled={isPending}
          />
          <Select
            name="category"
            label="Category"
            defaultValue="Friends"
            disabled={isPending}
          >
            <option value="Friends">Friends</option>
            <option value="Travel">Travel</option>
            <option value="University">University</option>
            <option value="Family">Family</option>
            <option value="Other">Other</option>
          </Select>
          <Textarea
            name="description"
            label="Description (optional)"
            placeholder="Shared expenses, outings, and trips"
            disabled={isPending}
          />
          <Input
            label="Default currency"
            value="LKR — Sri Lankan Rupee"
            readOnly
            disabled
          />

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              fullWidth
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" fullWidth disabled={isPending}>
              {isPending ? "Creating..." : "Create group"}
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}

export function JoinGroupSheetButton({
  fullWidth = false,
}: {
  fullWidth?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<InviteCodeActionResult | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setResult(null);
    const res = await joinGroupByInviteCodeAction(code);
    setPending(false);
    setResult(res);
    if (res.status === "success" && res.groupId) {
      setOpen(false);
      router.push(`/groups/${res.groupId}`);
      router.refresh();
    }
  }

  return (
    <>
      <Button
        variant="outline"
        fullWidth={fullWidth}
        onClick={() => setOpen(true)}
      >
        <Ticket className="h-4 w-4 text-brand" />
        Join group
      </Button>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Join with invitation code"
        description="Enter the 8-character code shared by a group administrator."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {result?.status === "error" && result.message ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <p>{result.message}</p>
            </div>
          ) : null}
          {result?.status === "success" && result.message ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-positive/25 bg-positive-soft p-3 text-xs font-medium text-positive"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <p>{result.message}</p>
            </div>
          ) : null}

          <Input
            name="inviteCode"
            label="Invitation code"
            placeholder="e.g., ABCD2345"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={12}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            required
            className="font-mono tracking-[0.18em] uppercase text-center"
            disabled={pending}
          />

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              fullWidth
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" fullWidth disabled={pending}>
              {pending ? "Joining..." : "Join group"}
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}

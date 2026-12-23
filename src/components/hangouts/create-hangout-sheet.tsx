"use client";

import { useActionState, useState } from "react";
import { AlertCircle, CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Textarea } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import {
  createHangoutAction,
  type HangoutActionState,
} from "@/lib/hangouts/actions";

const initialState: HangoutActionState = { status: "idle" };

export interface HangoutGroupOption {
  id: string;
  name: string;
  members: Array<{ id: string; displayName: string; username: string }>;
}

export function CreateHangoutSheetButton({
  groups,
  defaultGroupId,
  fullWidth = false,
}: {
  groups: HangoutGroupOption[];
  defaultGroupId?: string;
  fullWidth?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState(
    defaultGroupId ?? groups[0]?.id ?? "",
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [state, formAction, isPending] = useActionState(
    createHangoutAction,
    initialState,
  );

  const activeGroup = groups.find((g) => g.id === selectedGroupId);
  const today = new Date().toISOString().slice(0, 10);

  function toggleParticipant(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  return (
    <>
      <Button
        variant="primary"
        fullWidth={fullWidth}
        disabled={groups.length === 0}
        onClick={() => setOpen(true)}
      >
        <CalendarPlus className="h-4 w-4" />
        New hangout
      </Button>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Create hangout"
        description="Select only the friends actually joining this outing."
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

          <Select
            name="groupId"
            label="Group"
            value={selectedGroupId}
            onChange={(e) => {
              setSelectedGroupId(e.target.value);
              setSelectedIds([]);
            }}
            required
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </Select>

          <Input
            name="title"
            label="Hangout name"
            placeholder="e.g., Fort Lighthouse Brunch"
            required
            disabled={isPending}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              name="occurredOn"
              label="Date"
              type="date"
              defaultValue={today}
              required
              disabled={isPending}
            />
            <Input
              name="location"
              label="Location (optional)"
              placeholder="e.g., Galle Fort"
              disabled={isPending}
            />
          </div>

          <Textarea
            name="description"
            label="Description (optional)"
            placeholder="Notes about this outing"
            disabled={isPending}
          />

          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">
              Select participants ({selectedIds.length} selected)
            </p>
            <p className="text-xs text-text-muted">
              Only selected participants will share expenses for this hangout.
            </p>
            <div className="space-y-1.5 rounded-xl border border-border bg-surface-muted/40 p-2">
              {(activeGroup?.members ?? []).map((member) => {
                const checked = selectedIds.includes(member.id);
                return (
                  <label
                    key={member.id}
                    className="flex min-h-11 items-center gap-3 rounded-lg px-2.5 py-2 cursor-pointer transition-colors hover:bg-surface-muted"
                  >
                    <input
                      type="checkbox"
                      name="participantIds"
                      value={member.id}
                      checked={checked}
                      onChange={() => toggleParticipant(member.id)}
                      className="h-4 w-4 accent-[var(--brand)] rounded"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {member.displayName}
                      </span>
                      <span className="block text-xs text-text-muted">
                        @{member.username}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              fullWidth
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              fullWidth
              disabled={isPending || selectedIds.length === 0}
            >
              {isPending ? "Creating..." : "Create hangout"}
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}

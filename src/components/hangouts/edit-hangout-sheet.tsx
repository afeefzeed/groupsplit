"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Pencil, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import {
  addHangoutParticipantAction,
  updateHangoutAction,
  type HangoutActionState,
} from "@/lib/hangouts/actions";

const initialState: HangoutActionState = { status: "idle" };

export function EditHangoutSheetButton({
  hangout,
}: {
  hangout: {
    id: string;
    title: string;
    description: string | null;
    occurred_on: string;
    location: string | null;
  };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, formAction, isPending] = useActionState(
    updateHangoutAction,
    initialState,
  );

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11"
        onClick={() => setOpen(true)}
      >
        <Pencil className="h-3.5 w-3.5" />
        Edit
      </Button>

      <Sheet
        open={open}
        onClose={() => {
          if (!isPending) setOpen(false);
        }}
        title="Edit hangout"
        description="Update name, date, location, or notes."
      >
        {state.status === "success" ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-xl border border-positive/25 bg-positive-soft p-3 text-xs font-medium text-positive">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <p>{state.message}</p>
            </div>
            <Button
              type="button"
              variant="primary"
              fullWidth
              onClick={() => {
                setOpen(false);
                router.refresh();
              }}
            >
              Done
            </Button>
          </div>
        ) : (
          <form action={formAction} className="space-y-4">
            <input type="hidden" name="hangoutId" value={hangout.id} />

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
              name="title"
              label="Hangout name"
              defaultValue={hangout.title}
              required
              disabled={isPending}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                name="occurredOn"
                label="Date"
                type="date"
                defaultValue={hangout.occurred_on}
                required
                disabled={isPending}
              />
              <Input
                name="location"
                label="Location"
                defaultValue={hangout.location ?? ""}
                placeholder="Optional"
                disabled={isPending}
              />
            </div>
            <Textarea
              name="description"
              label="Notes"
              defaultValue={hangout.description ?? ""}
              placeholder="Optional"
              disabled={isPending}
            />

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                fullWidth
                disabled={isPending}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" fullWidth disabled={isPending}>
                {isPending ? "Saving..." : "Save changes"}
              </Button>
            </div>
          </form>
        )}
      </Sheet>
    </>
  );
}

export function AddHangoutParticipantBox({
  hangoutId,
  candidates,
}: {
  hangoutId: string;
  candidates: Array<{ id: string; displayName: string; username: string }>;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [addedIds, setAddedIds] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ text: string; isError: boolean } | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const available = candidates.filter((c) => !addedIds.includes(c.id));
  if (available.length === 0) return null;

  const q = query.trim().toLowerCase().replace(/^@+/, "");
  const filtered = q
    ? available.filter(
        (c) =>
          c.username.toLowerCase().includes(q) ||
          c.displayName.toLowerCase().includes(q),
      )
    : available;

  const handleAdd = (person: { id: string; displayName: string }) => {
    setMsg(null);
    setAddingId(person.id);
    startTransition(async () => {
      const res = await addHangoutParticipantAction(hangoutId, person.id);
      setAddingId(null);
      if (res.status === "error") {
        setMsg({ text: res.message ?? "Could not add.", isError: true });
        return;
      }
      setAddedIds((prev) => [...prev, person.id]);
      setMsg({ text: `${person.displayName} added.`, isError: false });
      router.refresh();
    });
  };

  return (
    <div className="space-y-2.5 border-t border-border/80 pt-3">
      <p className="text-xs font-semibold text-text-secondary">
        Add participant
      </p>
      <Input
        placeholder="Search..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoComplete="off"
        autoCapitalize="none"
      />
      {msg ? (
        <p
          role={msg.isError ? "alert" : "status"}
          className={`text-xs font-medium ${msg.isError ? "text-negative" : "text-positive"}`}
        >
          {msg.text}
        </p>
      ) : null}
      <ul className="space-y-1">
        {filtered.map((c) => (
          <li
            key={c.id}
            className="flex items-center justify-between gap-2 rounded-lg bg-surface-muted/40 px-2.5 py-1.5"
          >
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-foreground">
                {c.displayName}
              </p>
              <p className="truncate text-[11px] text-text-muted">@{c.username}</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="soft"
              className="min-h-11 shrink-0"
              disabled={addingId === c.id}
              onClick={() => handleAdd(c)}
            >
              <UserPlus className="h-3.5 w-3.5" />
              {addingId === c.id ? "Adding..." : "Add"}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

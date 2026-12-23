"use client";

import { useState, useTransition } from "react";
import { AlertCircle, CheckCircle2, Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { addFriendToGroupAction } from "@/lib/groups/invite-actions";

export interface AddableFriendOption {
  id: string;
  displayName: string;
  username: string;
}

export function AddFriendToGroupCard({
  groupId,
  friends,
}: {
  groupId: string;
  friends: AddableFriendOption[];
}) {
  const [query, setQuery] = useState("");
  const [addedIds, setAddedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const normalized = query.trim().toLowerCase().replace(/^@+/, "");
  const available = friends.filter((f) => !addedIds.includes(f.id));
  const filtered = normalized
    ? available.filter(
        (f) =>
          f.username.toLowerCase().includes(normalized) ||
          f.displayName.toLowerCase().includes(normalized),
      )
    : available;

  const handleAdd = (friend: AddableFriendOption) => {
    setError(null);
    setSuccess(null);
    setAddingId(friend.id);
    startTransition(async () => {
      const res = await addFriendToGroupAction(groupId, friend.id);
      setAddingId(null);
      if (res.status === "error") {
        setError(res.message ?? "Could not add friend.");
        return;
      }
      setAddedIds((prev) => [...prev, friend.id]);
      setSuccess(`${friend.displayName} was added to the group.`);
    });
  };

  return (
    <Card padding="md" className="space-y-4">
      <CardHeader className="mb-0">
        <div>
          <CardTitle>Add friends without a code</CardTitle>
          <CardDescription>
            Search your accepted friends and add them straight to this group.
          </CardDescription>
        </div>
      </CardHeader>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{error}</p>
        </div>
      ) : null}

      {success ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-positive/25 bg-positive-soft p-3 text-xs font-medium text-positive"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{success}</p>
        </div>
      ) : null}

      {available.length === 0 ? (
        <p className="text-sm text-text-muted">
          All of your accepted friends are already in this group — or add new
          friends first in <strong>Friends</strong>.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="relative">
            <Input
              label="Search friends"
              placeholder="e.g., afeef"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
              autoCapitalize="none"
            />
          </div>

          {filtered.length === 0 ? (
            <p className="flex items-center gap-1.5 text-xs text-text-muted">
              <Search className="h-3.5 w-3.5" />
              No matching accepted friends left to add.
            </p>
          ) : (
            <ul className="divide-y divide-border/80 rounded-xl border border-border overflow-hidden">
              {filtered.map((friend) => (
                <li
                  key={friend.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {friend.displayName}
                    </p>
                    <p className="truncate text-xs text-text-muted">
                      @{friend.username}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="soft"
                    className="min-h-11 shrink-0"
                    disabled={addingId === friend.id}
                    onClick={() => handleAdd(friend)}
                  >
                    <UserPlus className="h-4 w-4" />
                    {addingId === friend.id ? "Adding..." : "Add"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

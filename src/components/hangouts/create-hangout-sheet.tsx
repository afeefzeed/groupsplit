"use client";

import { useActionState, useState } from "react";
import { AlertCircle, CalendarPlus, Users, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Textarea } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import {
  createFriendsHangoutAction,
  createHangoutAction,
  type HangoutActionState,
} from "@/lib/hangouts/actions";
import { cn } from "@/lib/utils/cn";
import { getTodaySLDate } from "@/lib/utils/date";

const initialState: HangoutActionState = { status: "idle" };

export interface HangoutGroupOption {
  id: string;
  name: string;
  members: Array<{ id: string; displayName: string; username: string }>;
}

export interface HangoutFriendOption {
  id: string;
  displayName: string;
  username: string;
}

export function CreateHangoutSheetButton({
  groups,
  friends = [],
  defaultGroupId,
  defaultMode,
  defaultSelectedFriendIds,
  fullWidth = false,
}: {
  groups: HangoutGroupOption[];
  friends?: HangoutFriendOption[];
  defaultGroupId?: string;
  defaultMode?: "group" | "friends";
  defaultSelectedFriendIds?: string[];
  fullWidth?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"group" | "friends">(
    defaultMode ?? (groups.length === 0 && friends.length > 0 ? "friends" : "group"),
  );
  const [selectedGroupId, setSelectedGroupId] = useState(
    defaultGroupId ?? groups[0]?.id ?? "",
  );
  const [selectedGroupMemberIds, setSelectedGroupMemberIds] = useState<string[]>(
    () => {
      const initial = groups.find((g) => g.id === (defaultGroupId ?? groups[0]?.id ?? ""));
      return initial ? initial.members.map((m) => m.id) : [];
    },
  );
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>(
    defaultSelectedFriendIds ?? [],
  );

  const [groupState, groupFormAction, isGroupPending] = useActionState(
    createHangoutAction,
    initialState,
  );
  const [friendsState, friendsFormAction, isFriendsPending] = useActionState(
    createFriendsHangoutAction,
    initialState,
  );

  const activeGroup = groups.find((g) => g.id === selectedGroupId);
  const today = getTodaySLDate();
  const isPending = mode === "group" ? isGroupPending : isFriendsPending;
  const activeState = mode === "group" ? groupState : friendsState;
  const canOpen = groups.length > 0 || friends.length > 0;

  function toggleGroupMember(id: string) {
    setSelectedGroupMemberIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function toggleFriend(id: string) {
    setSelectedFriendIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  return (
    <>
      <Button
        variant="primary"
        fullWidth={fullWidth}
        disabled={!canOpen}
        onClick={() => setOpen(true)}
      >
        <CalendarPlus className="h-4 w-4" />
        New hangout
      </Button>

      <Sheet
        open={open}
        onClose={() => {
          if (!isPending) setOpen(false);
        }}
        title="Create hangout"
        description="Start a Group Hangout or invite accepted friends directly without a group."
      >
        <div className="space-y-4">
          {/* Hangout mode toggle */}
          <div
            role="tablist"
            aria-label="Hangout type"
            className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-surface-muted p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "group"}
              onClick={() => setMode("group")}
              className={cn(
                "flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                mode === "group"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-text-muted hover:text-foreground",
              )}
            >
              <Users className="h-3.5 w-3.5" />
              Group Hangout
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "friends"}
              onClick={() => setMode("friends")}
              className={cn(
                "flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                mode === "friends"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-text-muted hover:text-foreground",
              )}
            >
              <UserCheck className="h-3.5 w-3.5" />
              Friends Hangout
            </button>
          </div>

          {activeState.status === "error" && activeState.message ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <p>{activeState.message}</p>
            </div>
          ) : null}

          {mode === "group" ? (
            groups.length === 0 ? (
              <p className="rounded-xl bg-surface-muted/60 p-4 text-xs text-text-secondary">
                You haven&apos;t joined any groups yet. Switch to{" "}
                <strong className="text-foreground">Friends Hangout</strong> or
                create a group first.
              </p>
            ) : (
              <form action={groupFormAction} className="space-y-4">
                <Select
                  name="groupId"
                  label="Group"
                  value={selectedGroupId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedGroupId(nextId);
                    const nextGroup = groups.find((g) => g.id === nextId);
                    setSelectedGroupMemberIds(nextGroup ? nextGroup.members.map((m) => m.id) : []);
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
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-foreground">
                      Select participants ({selectedGroupMemberIds.length} selected)
                    </p>
                    {(activeGroup?.members?.length ?? 0) > 1 ? (
                      <button
                        type="button"
                        onClick={() => {
                          const allIds = (activeGroup?.members ?? []).map((m) => m.id);
                          setSelectedGroupMemberIds(
                            selectedGroupMemberIds.length === allIds.length ? [] : allIds,
                          );
                        }}
                        className="text-xs font-medium text-brand hover:underline"
                      >
                        {selectedGroupMemberIds.length === (activeGroup?.members?.length ?? 0)
                          ? "Clear all"
                          : "Select all"}
                      </button>
                    ) : null}
                  </div>
                  <p className="text-xs text-text-muted">
                    Only selected participants will share expenses for this hangout.
                  </p>
                  <div className="space-y-1.5 rounded-xl border border-border bg-surface-muted/40 p-2">
                    {(activeGroup?.members ?? []).map((member) => {
                      const checked = selectedGroupMemberIds.includes(member.id);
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
                            onChange={() => toggleGroupMember(member.id)}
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
                    disabled={isPending}
                    onClick={() => setOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    fullWidth
                    disabled={isPending || selectedGroupMemberIds.length === 0}
                  >
                    {isPending ? "Creating..." : "Create hangout"}
                  </Button>
                </div>
              </form>
            )
          ) : friends.length === 0 ? (
            <p className="rounded-xl bg-surface-muted/60 p-4 text-xs text-text-secondary">
              Add and accept at least one friend in{" "}
              <strong className="text-foreground">Friends</strong> before
              creating a friends-only hangout.
            </p>
          ) : (
            <form action={friendsFormAction} className="space-y-4">
              <Input
                name="title"
                label="Hangout name"
                placeholder="e.g., Friday Coffee Catch-up"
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
                  placeholder="e.g., Colombo 07"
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
                  Select friends ({selectedFriendIds.length} selected · you are included automatically)
                </p>
                <p className="text-xs text-text-muted">
                  No group required. Only accepted friends can be added.
                </p>
                <div className="space-y-1.5 rounded-xl border border-border bg-surface-muted/40 p-2">
                  {friends.map((friend) => {
                    const checked = selectedFriendIds.includes(friend.id);
                    return (
                      <label
                        key={friend.id}
                        className="flex min-h-11 items-center gap-3 rounded-lg px-2.5 py-2 cursor-pointer transition-colors hover:bg-surface-muted"
                      >
                        <input
                          type="checkbox"
                          name="friendIds"
                          value={friend.id}
                          checked={checked}
                          onChange={() => toggleFriend(friend.id)}
                          className="h-4 w-4 accent-[var(--brand)] rounded"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">
                            {friend.displayName}
                          </span>
                          <span className="block text-xs text-text-muted">
                            @{friend.username}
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
                  disabled={isPending}
                  onClick={() => setOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  fullWidth
                  disabled={isPending || selectedFriendIds.length === 0}
                >
                  {isPending ? "Creating..." : "Create friends hangout"}
                </Button>
              </div>
            </form>
          )}
        </div>
      </Sheet>
    </>
  );
}

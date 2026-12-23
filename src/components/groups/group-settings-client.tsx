"use client";

import { useActionState, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  RefreshCw,
  Shield,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, Textarea } from "@/components/ui/select";
import {
  removeGroupMemberAction,
  transferOwnershipAction,
  updateGroupAction,
  type GroupActionState,
} from "@/lib/groups/actions";
import {
  getGroupInviteCodeAction,
  rotateGroupInviteCodeAction,
} from "@/lib/groups/invite-actions";

const initialState: GroupActionState = { status: "idle" };

export function GroupEditForm({
  groupId,
  name,
  category,
  description,
}: {
  groupId: string;
  name: string;
  category: string;
  description: string | null;
}) {
  const [state, formAction, isPending] = useActionState(
    updateGroupAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="groupId" value={groupId} />
      {state.message ? (
        <div
          role={state.status === "error" ? "alert" : "status"}
          className={
            state.status === "error"
              ? "flex items-start gap-2 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative"
              : "flex items-start gap-2 rounded-xl border border-positive/25 bg-positive-soft p-3 text-xs font-medium text-positive"
          }
        >
          {state.status === "error" ? (
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          )}
          <p>{state.message}</p>
        </div>
      ) : null}

      <Input name="name" label="Group name" defaultValue={name} required disabled={isPending} />
      <Select name="category" label="Category" defaultValue={category} disabled={isPending}>
        <option value="Friends">Friends</option>
        <option value="Travel">Travel</option>
        <option value="University">University</option>
        <option value="Family">Family</option>
        <option value="Other">Other</option>
      </Select>
      <Textarea
        name="description"
        label="Description"
        defaultValue={description ?? ""}
        disabled={isPending}
      />
      <Button type="submit" variant="primary" disabled={isPending}>
        {isPending ? "Saving..." : "Save changes"}
      </Button>
    </form>
  );
}

export function AdminInviteCodeCard({ groupId }: { groupId: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function reveal() {
    setLoading(true);
    setMessage(null);
    const res = await getGroupInviteCodeAction(groupId);
    setLoading(false);
    if (res.status === "success" && res.inviteCode) {
      setCode(res.inviteCode);
    } else {
      setMessage(res.message ?? "Could not load invitation code.");
    }
  }

  async function rotate() {
    setLoading(true);
    setMessage(null);
    const res = await rotateGroupInviteCodeAction(groupId);
    setLoading(false);
    if (res.status === "success" && res.inviteCode) {
      setCode(res.inviteCode);
      setMessage("Invitation code rotated. The previous code is now invalid.");
    } else {
      setMessage(res.message ?? "Could not rotate invitation code.");
    }
  }

  async function copyCode() {
    if (!code) return;
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <Card padding="md" className="space-y-4 border-brand/25">
      <CardHeader className="mb-0">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-soft-foreground">
            <KeyRound className="h-[18px] w-[18px]" />
          </span>
          <div>
            <CardTitle>Invitation code</CardTitle>
            <CardDescription>
              Admin-only. Regular members cannot view or rotate this code.
            </CardDescription>
          </div>
        </div>
        <Badge variant="brand">Admin only</Badge>
      </CardHeader>

      {code ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted px-4 py-3">
          <span className="font-mono text-lg font-semibold tracking-[0.2em] text-foreground tabular-nums">
            {code}
          </span>
          <Button variant="ghost" size="icon" onClick={copyCode} aria-label="Copy invite code">
            {copied ? <Check className="h-4 w-4 text-positive" /> : <Copy className="h-4 w-4" />}
          </Button>
        </div>
      ) : null}

      {message ? (
        <p className="text-xs text-text-secondary">{message}</p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={reveal} disabled={loading}>
          {code ? "Refresh code" : "Reveal code"}
        </Button>
        <Button variant="outline" onClick={rotate} disabled={loading}>
          <RefreshCw className="h-4 w-4" />
          Rotate code
        </Button>
      </div>
    </Card>
  );
}

export function MemberAdminList({
  groupId,
  currentUserId,
  members,
}: {
  groupId: string;
  currentUserId: string;
  members: Array<{ userId: string; displayName: string; username: string; role: "admin" | "member" }>;
}) {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleTransfer(targetId: string) {
    setBusyId(targetId);
    setStatusMsg(null);
    const res = await transferOwnershipAction(groupId, targetId);
    setBusyId(null);
    setStatusMsg(res.message ?? null);
  }

  async function handleRemove(targetId: string) {
    setBusyId(targetId);
    setStatusMsg(null);
    const res = await removeGroupMemberAction(groupId, targetId);
    setBusyId(null);
    setStatusMsg(res.message ?? null);
  }

  return (
    <div className="space-y-3">
      {statusMsg ? (
        <p className="rounded-xl bg-surface-muted px-3 py-2 text-xs text-text-secondary">
          {statusMsg}
        </p>
      ) : null}

      <ul className="divide-y divide-border/80">
        {members.map((m) => (
          <li
            key={m.userId}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-medium text-foreground">
                  {m.displayName}
                </p>
                <Badge variant={m.role === "admin" ? "brand" : "neutral"}>
                  {m.role}
                </Badge>
              </div>
              <p className="text-xs text-text-muted">@{m.username}</p>
            </div>

            {m.userId !== currentUserId ? (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {m.role !== "admin" ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busyId === m.userId}
                    onClick={() => handleTransfer(m.userId)}
                  >
                    <Shield className="h-3.5 w-3.5" />
                    Make admin
                  </Button>
                ) : null}
                <Button
                  variant="danger"
                  size="sm"
                  disabled={busyId === m.userId}
                  onClick={() => handleRemove(m.userId)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { Check, UserMinus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  cancelFriendRequestAction,
  removeFriendAction,
  respondFriendRequestAction,
} from "@/lib/friends/actions";

export function IncomingRequestActions({
  friendshipId,
}: {
  friendshipId: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const handle = (decision: "accepted" | "rejected") => {
    setError(null);
    startTransition(async () => {
      const res = await respondFriendRequestAction(friendshipId, decision);
      if (res.status === "error") setError(res.message ?? "Action failed.");
    });
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="primary"
          disabled={pending}
          onClick={() => handle("accepted")}
        >
          <Check className="h-4 w-4" />
          Accept
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => handle("rejected")}
        >
          <X className="h-4 w-4" />
          Reject
        </Button>
      </div>
      {error ? <p className="text-xs text-negative">{error}</p> : null}
    </div>
  );
}

export function OutgoingRequestActions({
  friendshipId,
}: {
  friendshipId: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const handleCancel = () => {
    setError(null);
    startTransition(async () => {
      const res = await cancelFriendRequestAction(friendshipId);
      if (res.status === "error") setError(res.message ?? "Could not cancel.");
    });
  };

  return (
    <div className="space-y-1.5">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={handleCancel}
      >
        <X className="h-4 w-4" />
        {pending ? "Cancelling..." : "Cancel"}
      </Button>
      {error ? <p className="text-xs text-negative">{error}</p> : null}
    </div>
  );
}

export function RemoveFriendButton({
  friendshipId,
  displayName,
}: {
  friendshipId: string;
  displayName: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const handleRemove = () => {
    setError(null);
    startTransition(async () => {
      const res = await removeFriendAction(friendshipId);
      if (res.status === "error") {
        setError(res.message ?? "Could not remove friend.");
        setConfirming(false);
      }
    });
  };

  if (confirming) {
    return (
      <div className="flex flex-col items-end gap-1">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="danger"
            disabled={pending}
            onClick={handleRemove}
          >
            {pending ? "Removing..." : "Confirm"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => setConfirming(false)}
          >
            Keep
          </Button>
        </div>
        <p className="text-[11px] text-text-muted">
          History stays preserved.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <Button
        type="button"
        size="sm"
        variant="ghost"
        aria-label={`Remove ${displayName}`}
        onClick={() => setConfirming(true)}
      >
        <UserMinus className="h-4 w-4" />
        Remove
      </Button>
      {error ? <p className="text-xs text-negative">{error}</p> : null}
    </div>
  );
}

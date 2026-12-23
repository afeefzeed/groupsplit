"use client";

import { useState, useTransition } from "react";
import { AlertCircle, CheckCircle2, Search, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  searchUsersByUsernameAction,
  sendFriendRequestAction,
  type FriendSearchResult,
} from "@/lib/friends/actions";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "GS";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

export function FriendSearch() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FriendSearchResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [searching, startSearch] = useTransition();
  const [sendingId, setSendingId] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    startSearch(async () => {
      const res = await searchUsersByUsernameAction(query);
      if (res.error) {
        setError(res.error);
        setResults(null);
        return;
      }
      setResults(res.results);
    });
  };

  const handleSendRequest = async (userId: string) => {
    setError(null);
    setFeedback(null);
    setSendingId(userId);
    const res = await sendFriendRequestAction(userId);
    setSendingId(null);

    if (res.status === "error") {
      setError(res.message ?? "Could not send friend request.");
      return;
    }

    setFeedback("Friend request sent.");
    setResults((prev) =>
      prev
        ? prev.map((u) =>
            u.user_id === userId
              ? { ...u, friendship_status: "pending", is_incoming: false }
              : u,
          )
        : prev,
    );
  };

  return (
    <Card padding="md" className="space-y-4">
      <form onSubmit={handleSubmit} className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
        <div className="flex-1 min-w-0">
          <Input
            label="Find friends by username"
            placeholder="e.g., afeef"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
        </div>
        <Button
          type="submit"
          variant="primary"
          fullWidth
          className="sm:w-auto"
          disabled={searching || query.trim().length < 2}
        >
          <Search className="h-4 w-4" />
          {searching ? "Searching..." : "Search"}
        </Button>
      </form>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{error}</p>
        </div>
      ) : null}

      {feedback ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-positive/25 bg-positive-soft p-3 text-xs font-medium text-positive"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{feedback}</p>
        </div>
      ) : null}

      {results !== null ? (
        results.length === 0 ? (
          <p className="text-sm text-text-muted py-2">
            No matching GroupSplit users found for &ldquo;{query.trim()}&rdquo;.
          </p>
        ) : (
          <ul className="divide-y divide-border/80 rounded-xl border border-border bg-card overflow-hidden">
            {results.map((user) => (
              <li
                key={user.user_id}
                className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-soft-foreground">
                    {getInitials(user.display_name)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {user.display_name}
                    </p>
                    <p className="truncate text-xs text-text-muted">
                      @{user.username}
                    </p>
                  </div>
                </div>

                <div className="shrink-0">
                  {user.friendship_status === "accepted" ? (
                    <Badge variant="positive">Friends</Badge>
                  ) : user.friendship_status === "pending" && user.is_incoming ? (
                    <Badge variant="brand">Respond below</Badge>
                  ) : user.friendship_status === "pending" ? (
                    <Badge variant="neutral">Request sent</Badge>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="soft"
                      fullWidth
                      className="sm:w-auto"
                      disabled={sendingId === user.user_id}
                      onClick={() => handleSendRequest(user.user_id)}
                    >
                      <UserPlus className="h-4 w-4" />
                      {sendingId === user.user_id ? "Sending..." : "Add friend"}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </Card>
  );
}

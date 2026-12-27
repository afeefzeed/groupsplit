"use client";

import { useState, useSyncExternalStore } from "react";
import { Bell, BellRing, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

function subscribeNoop() {
  return () => {};
}

function getPermissionSnapshot(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

function getServerSnapshot(): NotificationPermission | "unsupported" {
  return "default";
}

export function NotificationsPermissionCard() {
  const initialPermission = useSyncExternalStore(
    subscribeNoop,
    getPermissionSnapshot,
    getServerSnapshot,
  );
  const [override, setOverride] = useState<NotificationPermission | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const supported = initialPermission !== "unsupported";
  const permission: NotificationPermission =
    override ?? (supported ? initialPermission : "default");

  async function handleEnable() {
    if (!supported) return;
    setNote(null);
    const result = await Notification.requestPermission();
    setOverride(result);

    if (result === "granted") {
      try {
        const reg = await navigator.serviceWorker?.ready;
        if (reg) {
          const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
          if (vapidKey && reg.pushManager) {
            const sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: vapidKey,
            });
            await fetch("/api/push/subscribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(sub.toJSON()),
            });
          }
          await reg.showNotification("GroupSplit alerts enabled", {
            body: "You're ready for payment claim & loan alerts on this device.",
            icon: "/brand/groupsplit-symbol.svg",
          });
        }
      } catch {
        // Ignore preview notification failures
      }
      setNote("Device notifications enabled.");
    } else if (result === "denied") {
      setNote("Blocked in browser settings. Enable notifications in your site settings.");
    }
  }

  return (
    <Card padding="md" className="space-y-4">
      <CardHeader className="mb-0">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-soft-foreground">
            {permission === "granted" ? (
              <BellRing className="h-[18px] w-[18px]" />
            ) : (
              <Bell className="h-[18px] w-[18px]" />
            )}
          </span>
          <div>
            <CardTitle>Device notifications</CardTitle>
            <CardDescription>
              Enable alerts on this phone or browser for GroupSplit updates.
            </CardDescription>
          </div>
        </div>
        <Badge
          variant={
            !supported
              ? "neutral"
              : permission === "granted"
                ? "positive"
                : permission === "denied"
                  ? "negative"
                  : "neutral"
          }
        >
          {!supported
            ? "Unsupported"
            : permission === "granted"
              ? "On"
              : permission === "denied"
                ? "Blocked"
                : "Off"}
        </Badge>
      </CardHeader>

      {note ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-border bg-surface-muted/50 px-3 py-2 text-xs text-text-secondary"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-positive" />
          <p>{note}</p>
        </div>
      ) : null}

      {supported && permission !== "granted" ? (
        <Button
          type="button"
          variant="soft"
          fullWidth
          className="sm:w-auto"
          onClick={handleEnable}
        >
          <Bell className="h-4 w-4" />
          Enable notifications
        </Button>
      ) : null}
    </Card>
  );
}

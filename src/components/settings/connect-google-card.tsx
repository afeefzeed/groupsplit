"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, Mail } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function ConnectGoogleCard({
  isLinked,
  linkedEmail,
  callbackError,
}: {
  isLinked: boolean;
  linkedEmail?: string | null;
  callbackError?: string | null;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(callbackError ?? null);

  async function handleConnectGoogle() {
    setLoading(true);
    setError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent("/settings")}`;

      const { data, error: linkError } = await supabase.auth.linkIdentity({
        provider: "google",
        options: { redirectTo },
      });

      if (linkError) {
        const msg = linkError.message ?? "";
        const lower = msg.toLowerCase();
        if (lower.includes("manual linking")) {
          setError("Account linking is disabled in Supabase Auth settings. Turn on Enable Manual Linking.");
        } else if (lower.includes("already linked") || lower.includes("already exists")) {
          setError("This Gmail account is already linked to another GroupSplit account. Use a different Gmail or sign in with Google directly.");
        } else if (lower.includes("provider") && lower.includes("enabled")) {
          setError("Google provider is not enabled in Supabase Authentication → Providers.");
        } else {
          setError(msg ? `Could not connect Google: ${msg}` : "Could not start Google connection. Please try again.");
        }
        setLoading(false);
        return;
      }

      if (data?.url && typeof window !== "undefined") {
        window.location.assign(data.url);
      }
    } catch {
      setError("Could not connect Google account. Please try again.");
      setLoading(false);
    }
  }

  return (
    <Card padding="md" className="space-y-4">
      <CardHeader className="mb-0">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-soft-foreground">
            <Mail className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0">
            <CardTitle>Google / Gmail account</CardTitle>
            <CardDescription>
              {isLinked
                ? "Your Google account is linked so you can sign in with either Google or your username and PIN."
                : "Link your Gmail account to sign in with Google in addition to your username and PIN — keeping one persistent account."}
            </CardDescription>
          </div>
        </div>
        <Badge variant={isLinked ? "positive" : "neutral"}>
          {isLinked ? "Connected" : "Not linked"}
        </Badge>
      </CardHeader>

      {isLinked ? (
        <div className="flex items-center gap-2 rounded-xl border border-positive/25 bg-positive-soft px-3.5 py-2.5 text-xs font-medium text-positive">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span className="truncate">
            {linkedEmail ? `Linked to ${linkedEmail}` : "Google account connected"}
          </span>
        </div>
      ) : (
        <div className="space-y-2.5">
          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <p>{error}</p>
            </div>
          ) : null}
          <Button
            type="button"
            variant="outline"
            fullWidth
            className="sm:w-auto"
            disabled={loading}
            onClick={handleConnectGoogle}
          >
            {loading ? "Redirecting to Google..." : "Connect Gmail / Google"}
          </Button>
        </div>
      )}
    </Card>
  );
}

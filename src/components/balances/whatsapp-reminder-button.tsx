"use client";

import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils/cn";

type ReminderLang = "en" | "singlish" | "ta";

const LANG_OPTIONS: Array<{ id: ReminderLang; label: string }> = [
  { id: "en", label: "English" },
  { id: "singlish", label: "Singlish" },
  { id: "ta", label: "தமிழ்" },
];

function buildMessage(
  lang: ReminderLang,
  personName: string,
  amountText: string,
  contextLabel: string,
): string {
  const ctx = contextLabel ? ` (${contextLabel})` : "";
  switch (lang) {
    case "ta":
      return `வணக்கம் ${personName}, ஒரு சிறிய நினைவூட்டல் — GroupSplit-ல் ${amountText}${ctx} நிலுவையில் உள்ளது. நேரம் கிடைக்கும்போது அனுப்பி வையுங்கள். நன்றி!`;
    case "singlish":
      return `Hey ${personName}, podi reminder ekak — GroupSplit eke ${amountText}${ctx} pending thiyenawa. Free welawaka daanna. Thanks!`;
    default:
      return `Hey ${personName}, friendly reminder — ${amountText} is pending on GroupSplit${ctx}. Send whenever you're free, thanks!`;
  }
}

export function WhatsappReminderButton({
  personName,
  amountText,
  contextLabel,
}: {
  personName: string;
  amountText: string;
  contextLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<ReminderLang>("en");

  const message = buildMessage(lang, personName, amountText, contextLabel);
  const waUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Remind ${personName} on WhatsApp`}
        className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border bg-card text-positive transition-colors hover:bg-positive-soft"
      >
        <MessageCircle className="h-4 w-4" />
      </button>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={`Remind ${personName}`}
        description="Choose a language and send a polite reminder on WhatsApp."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-border bg-surface-muted p-1">
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLang(opt.id)}
                className={cn(
                  "min-h-10 cursor-pointer rounded-lg text-xs font-semibold transition-colors",
                  lang === opt.id
                    ? "bg-card text-foreground shadow-sm"
                    : "text-text-muted hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 text-sm leading-relaxed text-foreground">
            {message}
          </div>

          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className={buttonClasses({ variant: "primary", size: "lg", fullWidth: true })}
          >
            <MessageCircle className="h-4 w-4" />
            Send on WhatsApp
          </a>
        </div>
      </Sheet>
    </>
  );
}

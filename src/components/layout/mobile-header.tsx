import Link from "next/link";
import { Bell } from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import type { AuthenticatedMember } from "@/lib/auth/session";

export function MobileHeader({ member }: { member: AuthenticatedMember }) {
  return (
    <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-background/90 px-4 py-2.5 pt-safe backdrop-blur-md lg:hidden">
      <Link
        href="/dashboard"
        className="min-h-11 inline-flex items-center rounded-lg focus-visible:outline-2"
      >
        <BrandLogo />
      </Link>
      <div className="flex items-center gap-1.5">
        <Link
          href="/notifications"
          aria-label="Notifications"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-text-secondary transition-colors hover:bg-surface-muted hover:text-foreground"
        >
          <Bell className="h-[18px] w-[18px]" strokeWidth={1.9} />
        </Link>
        <ThemeSwitcher variant="icon" />
        <Link
          href="/settings"
          aria-label="Profile and settings"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-brand-soft text-xs font-semibold text-brand-soft-foreground transition-colors hover:opacity-90"
        >
          {member.initials}
        </Link>
      </div>
    </header>
  );
}

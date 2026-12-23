"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLogo } from "@/components/layout/brand-logo";
import { NavIcon } from "@/components/layout/nav-icon";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import type { AuthenticatedMember } from "@/lib/auth/session";
import { PRIMARY_NAV_ITEMS } from "@/lib/constants/navigation";
import { cn } from "@/lib/utils/cn";

export function DesktopSidebar({ member }: { member: AuthenticatedMember }) {
  const pathname = usePathname();

  return (
    <aside
      aria-label="Primary navigation"
      className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 lg:w-64 lg:flex-col border-r border-border bg-card z-30"
    >
      <div className="flex h-16 items-center justify-between px-5 border-b border-border/80">
        <Link href="/dashboard" className="rounded-lg focus-visible:outline-2">
          <BrandLogo />
        </Link>
        <ThemeSwitcher variant="icon" className="h-9 w-9 rounded-lg" />
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <p className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-text-muted">
          Workspace
        </p>
        {PRIMARY_NAV_ITEMS.map((item) => {
          const isActive =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors duration-150",
                isActive
                  ? "bg-brand-soft text-brand-soft-foreground"
                  : "text-text-secondary hover:bg-surface-muted hover:text-foreground",
              )}
            >
              <NavIcon
                name={item.icon}
                className={cn(
                  "h-[18px] w-[18px] shrink-0",
                  isActive ? "text-brand" : "text-text-muted",
                )}
              />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-border/80 p-3">
        <Link
          href="/settings"
          className="flex items-center gap-3 rounded-xl p-2.5 transition-colors hover:bg-surface-muted"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand-soft-foreground">
            {member.initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">
              {member.displayName}
            </p>
            <p className="truncate text-xs text-text-muted">
              @{member.username} · {member.defaultCurrency}
            </p>
          </div>
        </Link>
      </div>
    </aside>
  );
}

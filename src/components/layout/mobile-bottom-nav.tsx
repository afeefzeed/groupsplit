"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarPlus, ChevronRight, MoreHorizontal } from "lucide-react";
import { NavIcon } from "@/components/layout/nav-icon";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import { Sheet } from "@/components/ui/sheet";
import type { AuthenticatedMember } from "@/lib/auth/session";
import { PRIMARY_NAV_ITEMS } from "@/lib/constants/navigation";
import { cn } from "@/lib/utils/cn";

export function MobileBottomNav({ member }: { member: AuthenticatedMember }) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  const primaryTabs = PRIMARY_NAV_ITEMS.filter((item) => item.showInMobileBar);
  const secondaryItems = PRIMARY_NAV_ITEMS.filter(
    (item) => !item.showInMobileBar,
  );
  const isSecondaryActive = secondaryItems.some(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );

  return (
    <>
      {/* Floating Hangout shortcut (bottom-right above mobile nav bar) */}
      {pathname !== "/hangouts" ? (
        <Link
          href="/hangouts?mode=friends"
          aria-label="New hangout"
          className="fixed bottom-[calc(68px+env(safe-area-inset-bottom)+12px)] right-4 z-20 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-semibold text-brand-foreground shadow-lg ring-1 ring-border/20 transition-transform active:scale-95 lg:hidden"
        >
          <CalendarPlus className="h-4 w-4" />
          Hangout
        </Link>
      ) : null}

      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur-md pb-safe lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-stretch px-1 pt-1">
          {primaryTabs.map((item) => {
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors duration-150",
                  isActive
                    ? "text-brand"
                    : "text-text-muted hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-11 items-center justify-center rounded-full transition-colors duration-150",
                    isActive && "bg-brand-soft",
                  )}
                >
                  <NavIcon name={item.icon} className="h-[18px] w-[18px]" />
                </span>
                <span
                  className={cn(
                    "text-[11px] leading-tight truncate max-w-full",
                    isActive ? "font-semibold" : "font-medium",
                  )}
                >
                  {item.shortLabel}
                </span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-expanded={moreOpen}
            aria-label="More navigation options"
            className={cn(
              "flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors duration-150 cursor-pointer",
              isSecondaryActive
                ? "text-brand"
                : "text-text-muted hover:text-foreground",
            )}
          >
            <span
              className={cn(
                "flex h-7 w-11 items-center justify-center rounded-full transition-colors duration-150",
                isSecondaryActive && "bg-brand-soft",
              )}
            >
              <MoreHorizontal className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </span>
            <span
              className={cn(
                "text-[11px] leading-tight",
                isSecondaryActive ? "font-semibold" : "font-medium",
              )}
            >
              More
            </span>
          </button>
        </div>
      </nav>

      <Sheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="More"
        description="Settlements, settings, and appearance."
      >
        <div className="space-y-5">
          <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface-muted/60 p-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand-soft-foreground">
              {member.initials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">
                {member.displayName}
              </p>
              <p className="truncate text-xs text-text-muted">
                @{member.username} · Default currency {member.defaultCurrency}
              </p>
            </div>
          </div>

          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {secondaryItems.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  className={cn(
                    "flex min-h-[56px] items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-surface-muted",
                    isActive && "bg-brand-soft/60",
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                        isActive
                          ? "bg-brand text-brand-foreground"
                          : "bg-surface-muted text-text-secondary",
                      )}
                    >
                      <NavIcon name={item.icon} className="h-[18px] w-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">
                        {item.label}
                      </p>
                      <p className="text-xs text-text-muted leading-snug">
                        {item.description}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-text-muted" />
                </Link>
              );
            })}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wider text-text-muted">
              Appearance
            </p>
            <ThemeSwitcher variant="segmented" />
          </div>
        </div>
      </Sheet>
    </>
  );
}

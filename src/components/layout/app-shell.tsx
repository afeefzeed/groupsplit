import { type ReactNode } from "react";
import { DesktopSidebar } from "@/components/layout/desktop-sidebar";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { MobileHeader } from "@/components/layout/mobile-header";
import type { AuthenticatedMember } from "@/lib/auth/session";

/**
 * Mobile-first authenticated application shell:
 * - Mobile (< lg): sticky compact top header + fixed safe-area bottom nav
 * - Desktop (lg+): fixed left sidebar + spacious centered main area
 */
export function AppShell({
  children,
  member,
}: {
  children: ReactNode;
  member: AuthenticatedMember;
}) {
  return (
    <div className="min-h-[100dvh] bg-background text-foreground flex flex-col lg:flex-row">
      <DesktopSidebar member={member} />

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <MobileHeader member={member} />

        <main className="flex-1 w-full min-w-0">
          <div className="mx-auto w-full max-w-6xl px-4 pt-4 pb-28 sm:px-6 sm:pt-6 lg:px-8 lg:py-8">
            {children}
          </div>
        </main>
      </div>

      <MobileBottomNav member={member} />
    </div>
  );
}

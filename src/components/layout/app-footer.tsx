import { cn } from "@/lib/utils/cn";

export function AppFooter({ className }: { className?: string }) {
  return (
    <footer
      className={cn(
        "w-full text-center text-xs text-text-muted py-4 px-4 select-none",
        className,
      )}
    >
      <p>© 2026 afeefzeed. All rights reserved.</p>
    </footer>
  );
}

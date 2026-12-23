import Link from "next/link";
import { Compass } from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function NotFound() {
  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-background px-4 py-12">
      <div className="mb-8">
        <BrandLogo />
      </div>
      <div className="w-full max-w-md">
        <EmptyState
          icon={<Compass className="h-6 w-6" />}
          title="Page not found"
          description="The route you tried to open doesn't exist in this GroupSplit preview."
          action={
            <Link
              href="/dashboard"
              className={buttonClasses({ fullWidth: true, className: "sm:w-auto" })}
            >
              Back to dashboard
            </Link>
          }
        />
      </div>
    </div>
  );
}

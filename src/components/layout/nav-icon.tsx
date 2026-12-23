import {
  ArrowLeftRight,
  Bell,
  CalendarDays,
  Home,
  LogIn,
  Scale,
  Settings,
  Users,
} from "lucide-react";
import type { NavIconName } from "@/lib/constants/navigation";

export function NavIcon({
  name,
  className = "h-5 w-5",
}: {
  name: NavIconName;
  className?: string;
}) {
  switch (name) {
    case "home":
      return <Home className={className} strokeWidth={1.85} />;
    case "users":
      return <Users className={className} strokeWidth={1.85} />;
    case "calendar":
      return <CalendarDays className={className} strokeWidth={1.85} />;
    case "scale":
      return <Scale className={className} strokeWidth={1.85} />;
    case "arrow-left-right":
      return <ArrowLeftRight className={className} strokeWidth={1.85} />;
    case "bell":
      return <Bell className={className} strokeWidth={1.85} />;
    case "settings":
      return <Settings className={className} strokeWidth={1.85} />;
    case "log-in":
      return <LogIn className={className} strokeWidth={1.85} />;
  }
}

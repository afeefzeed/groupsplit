export type NavIconName =
  | "home"
  | "user-plus"
  | "users"
  | "calendar"
  | "scale"
  | "hand-coins"
  | "arrow-left-right"
  | "bell"
  | "settings"
  | "log-in";

export interface NavItem {
  label: string;
  shortLabel: string;
  href: string;
  icon: NavIconName;
  description: string;
  showInMobileBar?: boolean;
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    shortLabel: "Home",
    href: "/dashboard",
    icon: "home",
    description: "Overview of your shared balances and activity",
    showInMobileBar: true,
  },
  {
    label: "Friends",
    shortLabel: "Friends",
    href: "/friends",
    icon: "user-plus",
    description: "Search usernames and manage friend requests",
    showInMobileBar: false,
  },
  {
    label: "Groups",
    shortLabel: "Groups",
    href: "/groups",
    icon: "users",
    description: "Manage friend circles, housemates, and trip crews",
    showInMobileBar: true,
  },
  {
    label: "Hangouts",
    shortLabel: "Hangouts",
    href: "/hangouts",
    icon: "calendar",
    description: "Track outings, dinners, and weekend trips",
    showInMobileBar: true,
  },
  {
    label: "Balances",
    shortLabel: "Balances",
    href: "/balances",
    icon: "scale",
    description: "I Have to Give and They Have to Give Me",
    showInMobileBar: true,
  },
  {
    label: "Loans",
    shortLabel: "Loans",
    href: "/loans",
    icon: "hand-coins",
    description: "Track personal money lent and borrowed with friends",
    showInMobileBar: false,
  },
  {
    label: "Settlements",
    shortLabel: "Settle",
    href: "/settlements",
    icon: "arrow-left-right",
    description: "Confirm or track partial payment claims",
    showInMobileBar: false,
  },
  {
    label: "Notifications",
    shortLabel: "Alerts",
    href: "/notifications",
    icon: "bell",
    description: "Payment requests, confirmations, and group updates",
    showInMobileBar: false,
  },
  {
    label: "Settings",
    shortLabel: "Settings",
    href: "/settings",
    icon: "settings",
    description: "Profile, personal PIN, and theme preferences",
    showInMobileBar: false,
  },
];

export type CurrencyCode = "LKR";

export type BalanceStatus = "owed" | "owing" | "settled";

export type SettlementStatus = "pending" | "completed" | "draft";

export type ActivityType = "expense" | "settlement" | "hangout" | "group";

export interface MemberSummary {
  id: string;
  name: string;
  initials: string;
  email: string;
  avatarTone: "emerald" | "amber" | "sky" | "rose" | "slate";
}

export interface GroupSummary {
  id: string;
  name: string;
  category: string;
  memberCount: number;
  /** Clearly labelled sample display value in LKR (not live-calculated). */
  netBalanceLKR: number;
  status: BalanceStatus;
  lastActivityLabel: string;
  accent: "teal" | "amber" | "rose" | "slate";
}

export interface HangoutSummary {
  id: string;
  title: string;
  groupName: string;
  dateLabel: string;
  location: string;
  attendeeCount: number;
  /** Clearly labelled sample display value in LKR. */
  totalSpendLKR: number;
  status: "open" | "settling" | "settled";
}

export interface ActivityItem {
  id: string;
  type: ActivityType;
  title: string;
  subtitle: string;
  timestampLabel: string;
  /** Signed sample display value in LKR. Positive = owed to you, negative = you owe. */
  amountLKR?: number;
  direction?: "in" | "out" | "neutral";
}

export interface DashboardSnapshot {
  isSampleData: true;
  currency: CurrencyCode;
  youOweLKR: number;
  owedToYouLKR: number;
  netBalanceLKR: number;
  groups: GroupSummary[];
  hangouts: HangoutSummary[];
  activities: ActivityItem[];
}

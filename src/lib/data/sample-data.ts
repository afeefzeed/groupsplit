import type { DashboardSnapshot, MemberSummary } from "@/types";

/**
 * PHASE 1 PREVIEW DATA ONLY.
 *
 * These static sample figures exist solely to demonstrate layout, LKR formatting,
 * typography hierarchy, and mobile usability before Supabase is connected.
 * They are NOT fetched from a database and are NOT live calculations.
 */
export const SAMPLE_PROFILE: MemberSummary = {
  id: "sample-user-1",
  name: "Kavindu Perera",
  initials: "KP",
  email: "kavindu@example.com",
  avatarTone: "emerald",
};

export const SAMPLE_DASHBOARD_DATA: DashboardSnapshot = {
  isSampleData: true,
  currency: "LKR",
  owedToYouLKR: 24850,
  youOweLKR: 8400,
  netBalanceLKR: 16450,
  groups: [
    {
      id: "grp-galle-trip",
      name: "Galle Weekend",
      category: "Road trip",
      memberCount: 5,
      netBalanceLKR: 14200,
      status: "owed",
      lastActivityLabel: "Updated 2h ago",
      accent: "teal",
    },
    {
      id: "grp-colombo-flat",
      name: "Colombo 05 Flat",
      category: "Housemates",
      memberCount: 3,
      netBalanceLKR: -4900,
      status: "owing",
      lastActivityLabel: "Updated yesterday",
      accent: "rose",
    },
    {
      id: "grp-friday-dinner",
      name: "Friday Dinner Crew",
      category: "Dining",
      memberCount: 6,
      netBalanceLKR: 10650,
      status: "owed",
      lastActivityLabel: "Updated 3d ago",
      accent: "amber",
    },
    {
      id: "grp-badminton",
      name: "Sunday Badminton",
      category: "Sports",
      memberCount: 4,
      netBalanceLKR: -3500,
      status: "owing",
      lastActivityLabel: "Updated 5d ago",
      accent: "slate",
    },
  ],
  hangouts: [
    {
      id: "hg-1",
      title: "Fort Lighthouse Brunch",
      groupName: "Galle Weekend",
      dateLabel: "Sat, 18 Dec",
      location: "Galle Fort",
      attendeeCount: 5,
      totalSpendLKR: 18500,
      status: "settling",
    },
    {
      id: "hg-2",
      title: "Park Street Dinner",
      groupName: "Friday Dinner Crew",
      dateLabel: "Fri, 17 Dec",
      location: "Colombo 02",
      attendeeCount: 6,
      totalSpendLKR: 32400,
      status: "open",
    },
    {
      id: "hg-3",
      title: "Highway Fuel & Tolls",
      groupName: "Galle Weekend",
      dateLabel: "Fri, 17 Dec",
      location: "Southern Expressway",
      attendeeCount: 5,
      totalSpendLKR: 11200,
      status: "settled",
    },
  ],
  activities: [
    {
      id: "act-1",
      type: "expense",
      title: "Nethmi added Fort Lighthouse Brunch",
      subtitle: "Galle Weekend · Split equally (5 ways)",
      timestampLabel: "2 hours ago",
      amountLKR: -3700,
      direction: "out",
    },
    {
      id: "act-2",
      type: "settlement",
      title: "Sahan recorded a repayment",
      subtitle: "Bank transfer · Friday Dinner Crew",
      timestampLabel: "Yesterday",
      amountLKR: 5400,
      direction: "in",
    },
    {
      id: "act-3",
      type: "expense",
      title: "You paid for Park Street Dinner",
      subtitle: "Friday Dinner Crew · Sample bill",
      timestampLabel: "2 days ago",
      amountLKR: 16200,
      direction: "in",
    },
    {
      id: "act-4",
      type: "hangout",
      title: "Monthly Electricity Bill added",
      subtitle: "Colombo 05 Flat · Utilities",
      timestampLabel: "3 days ago",
      amountLKR: -4900,
      direction: "out",
    },
    {
      id: "act-5",
      type: "group",
      title: "Created Sunday Badminton",
      subtitle: "4 friends added to group",
      timestampLabel: "5 days ago",
      direction: "neutral",
    },
  ],
};

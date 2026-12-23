# GroupSplit

A mobile-first group expense-sharing application built for friends to manage outings, shared debts, and repayments in **LKR (Sri Lankan Rupees)**.

> **Phase 1 Status — Foundation Implementation**
> This phase delivers the project architecture, design system, light/dark themes, mobile-first navigation shell, dashboard preview (with clearly labelled sample data), core route placeholders, and architecture documentation. Authentication, live expense calculations, and Supabase integration are planned for Phase 2+.

## Tech Stack

- **Framework:** Next.js App Router (TypeScript)
- **Styling:** Tailwind CSS v4 with semantic CSS custom properties
- **Icons:** Lucide React
- **Theming:** `next-themes` (Light, Dark, and System modes, persisted)
- **Planned Backend:** Supabase (Auth + PostgreSQL with RLS)
- **Planned Hosting:** Vercel

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — it redirects to `/dashboard`.

## Scripts

```bash
npm run dev      # Start local development server
npm run build    # Create production build
npm run start    # Run production server
npm run lint     # Run ESLint checks
npx tsc --noEmit # Run TypeScript type checking
```

## Implemented Routes (Phase 1)

| Route | Purpose |
| --- | --- |
| `/` | Redirects to `/dashboard` |
| `/dashboard` | Mobile-first dashboard preview with clearly labelled LKR sample data |
| `/login` | Auth screen UI placeholder (no real authentication yet) |
| `/groups` | Placeholder state for group management |
| `/hangouts` | Placeholder state for outings and shared trip events |
| `/balances` | Placeholder state for live member balance breakdown |
| `/settlements` | Placeholder state for repayment tracking and debt simplification |
| `/settings` | Live theme switcher (Light/Dark/System), sample profile, currency, and backend status |

## Project Structure

```text
src/
├── app/                   # Next.js App Router routes and layouts
│   ├── (app)/             # Main app shell route group
│   └── login/             # Standalone auth preview route
├── components/
│   ├── ui/                # Reusable design system primitives (Button, Card, Input, Sheet, etc.)
│   ├── layout/            # App shell, mobile header/bottom nav, desktop sidebar, theme switcher
│   └── dashboard/         # Dashboard preview sections
├── lib/
│   ├── constants/         # Single source of truth for navigation & metadata
│   ├── data/              # Clearly labelled Phase 1 sample preview data
│   ├── domain/            # Planned business logic boundaries (balances, settlements)
│   ├── db/                # Planned Supabase schema types and env contract
│   └── utils/             # Currency (LKR) and className helpers
└── types/                 # Shared TypeScript domain interfaces
```

## Mobile-First Principles

- Designed from **360px** upward and tuned for **375px, 390px, 402px, and 430px** phone viewports.
- Fixed bottom navigation bar on mobile with safe-area padding (`env(safe-area-inset-bottom)`).
- Minimum **44px** interactive touch targets on buttons, links, inputs, and sheet controls.
- Mobile-friendly bottom sheet (`Sheet`) for quick actions and secondary navigation.
- Zero horizontal scrolling and single-column card stacking on small screens.
- `tabular-nums` on every LKR financial figure for clean vertical alignment.

## Documentation

- [Architecture & Planned Supabase Schema](./docs/architecture.md)
- [Environment Variable Template](./.env.example)
- [Agent Guidelines](./AGENTS.md)

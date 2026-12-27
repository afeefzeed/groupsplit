<div align="center">
  <img src="./public/brand/groupsplit-symbol.svg" alt="GroupSplit Logo" width="64" height="64" />
  <h1>GroupSplit</h1>
  <p><strong>Split group bills, hangouts, and personal loans in LKR — no awkward math.</strong></p>
  <p>
    <a href="https://groupsplitt.vercel.app">Live App</a> ·
    <a href="#features">Features</a> ·
    <a href="#how-it-works">How It Works</a> ·
    <a href="#getting-started">Local Setup</a> ·
    <a href="#security">Security</a>
  </p>
</div>

---

## What is GroupSplit?

GroupSplit is a mobile-first web app built for friends in Sri Lanka to keep track of shared expenses in **LKR (Sri Lankan Rupees)** — trips, dinners, hangouts, shared rooms, and personal loans.

It answers two simple questions at any time:
1. **How much do I have to give?**
2. **How much do others have to give me?**

> **Important:** GroupSplit does **not** move real money. Friends pay each other outside the app (cash or bank transfer). GroupSplit simply records expenses, payment claims, and confirmations so everyone stays on the same page.

---

## Features

### Accounts & Security
- **Unique Username + Personal PIN** — One account works across every group you join. You choose your own 4–6 digit PIN; no admin can ever view or reset it.
- **Google Sign-In & Account Linking** — Optional Google sign-in, with mandatory personal PIN setup before accessing the app.
- **Theme Support** — Light, Dark (**Obsidian Slate**), and System modes, saved automatically.
- **Safe Account Deletion** — Accounts can only be deleted once every shared balance, personal loan, and pending claim is settled to **LKR 0.00** (group members are notified automatically).

### Friends & Profiles
- **Friends System** — Search friends by username, send/accept/reject/cancel requests, and remove friends without losing past financial history.
- **Auto-Friends in Groups** — Everyone in the same group is automatically connected as friends for easier splits and loans.
- **Friend Profiles (`/friends/[username]`)** — See shared expense balances, personal loans, total net balance, and quick actions (**Create Hangout**, **+ Loan**) in one place.

### Groups & Hangouts
- **Multi-Group Management** — Create groups with categories (Friends, Travel, University, Family, Other).
- **Admin-Only Invitation Codes** — Only group admins can view or rotate invite codes; regular members can never query them.
- **Add Friends Directly** — Add accepted friends to groups without sharing a code.
- **Two Types of Hangouts:**
  - **Group Hangout** — Belongs to a group; choose only the members who joined so non-participants are never charged.
  - **Friends Hangout** — Create an outing directly with accepted friends without making a group.
- **Participant-Only History** — Members only see hangouts, expenses, and activity logs they participated in or created.
- **Edit & Lifecycle Controls** — Edit hangout details, add participants later, reverse expenses safely, leave groups, or delete empty/settled groups.

### Exact Splitting & Balances
- **Integer Minor-Unit LKR Math** — Stored in integer cents (`bigint`) with deterministic rounding so money is never lost or created.
- **Quick Fill (Type-to-Add Expense)** — Type a line like *"Paid 4500 for dinner with Zimam"* or *"2.5k pizza with @zimam"* to auto-fill amount, title, payer, and participants instantly (runs locally with zero API cost).
- **AI Restaurant Bill Scanner (Optional)** — Snap or upload a restaurant bill photo inside **Add Expense** to auto-fill the total, venue title, and item notes via Gemini 2.5 Flash (photo is never stored or used as payment proof).
- **Smart Settle Plan** — Automatically simplifies messy group debts into the fewest possible transfers (e.g., *A → B → C* becomes a single *A → C* transfer).
- **Automatic Netting** — Shows clean **To Give** and **To Receive** totals per person (e.g., if you owe LKR 1,000 and they owe you LKR 1,000, it nets to zero).
- **English / Singlish / தமிழ் Reminders** — One-tap WhatsApp reminder sheet on `/balances` with polite templates in English, Singlish, and Tamil.

### Partial Payments & Confirmations
- **Mark as Paid** — Debtors can submit any partial or full payment amount up to what they owe.
- **Confirm or Reject** — Creditors get an in-app notification and choose **Confirm Received** or **Reject Payment**.
- **Pending Safety** — Pending and rejected claims **never** change confirmed balances. Duplicate confirmations and overpayments are blocked in PostgreSQL transactions.
- **Clear Status Badges** — Shows inline `Pending LKR X` badges and disables duplicate claims while waiting for confirmation.

### Personal Loans (Separate from Shared Expenses)
- Track money **I Lent** and **I Borrowed** separately so loans never mix with dinner/trip splits.
- **Acknowledgement Flow** — New loans start as `pending acknowledgement`; only acknowledged loans count toward confirmed totals (can also be **Disputed** or **Cancelled**).
- **Partial Repayments** — Pending repayments reserve available capacity using row-level locking (`FOR UPDATE`) so concurrent requests cannot exceed the remaining loan amount.

### Notifications, Feedback & Owner Admin
- **In-App Notifications** — Friend requests, hangout updates, payment claims, confirmations, rejections, loan acknowledgements, and repayments (all formatted in **Sri Lanka Standard Time — `Asia/Colombo`**).
- **Feedback & Bug Reports** — Built-in card inside `/settings` to send feedback directly to the owner.
- **Owner-Only `/admin` Dashboard** — Private platform overview for stats, member search/suspend, maintenance mode, live announcement banner, CSV export, feedback inbox, and admin audit log (never exposes PINs, hashes, or private financial records).

---

## How It Works

```text
1. Create an account (Username + personal 4–6 digit PIN, or Google + PIN)
2. Add friends (by username) or create a group (invite code or direct friend picker)
3. Start a Hangout (Group Hangout or Friends Hangout) & pick who joined
4. Add an Expense — GroupSplit divides it equally in exact LKR cents
5. Check Balances ("I Have to Give" / "They Have to Give Me")
6. Pay outside the app → tap "Mark as Paid" (supports partial amounts)
7. The other person taps "Confirm Received" → balance updates automatically
```

---

## App Routes

| Route | What it does |
| --- | --- |
| `/login`, `/register` | Sign in or create an account (Username + PIN or Google) |
| `/setup-pin` | Mandatory personal PIN setup for first-time Google sign-ins |
| `/forgot-pin` | Explains the PIN privacy & recovery policy |
| `/dashboard` | Quick summary of **To Give**, **To Receive**, recent hangouts & activity |
| `/friends` | Search users, manage requests, and view connected friends |
| `/friends/[username]` | Friend profile with shared balances, loans, and quick actions |
| `/groups` | List, create, and join groups (via invite code or friend picker) |
| `/groups/[id]` | Group overview, members, hangouts, and balances |
| `/groups/[id]/settings` | Admin-only invite code viewer/rotator, edit group, manage members, delete group |
| `/hangouts` | Separate **Friends Hangouts** and **Group Hangouts** lists + create button |
| `/hangouts/[id]` | Hangout details, expenses, equal splits, edit/add participant, reverse expense |
| `/balances` | Net **I Have to Give** / **They Have to Give Me**, **Smart Settle Plan**, **Mark as Paid**, and English/Singlish/தமிழ் WhatsApp reminders |
| `/api/scan-bill` | Server-only Gemini Vision endpoint that prefills expenses from a bill photo |
| `/loans`, `/loans/[id]` | Personal loans dashboard, acknowledgement, disputes, and partial repayments |
| `/settlements` | Pending payment claims (Confirm / Reject / Cancel) and immutable history |
| `/notifications` | Real-time in-app alerts formatted in `Asia/Colombo` time |
| `/settings` | Edit profile, connect Google, change PIN, theme, feedback form, sign out, delete account |
| `/admin` | Owner-only app overview, controls, feedback inbox, and audit log |

---

## Tech Stack

- **Frontend:** Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **Styling:** Tailwind CSS v4, Obsidian Slate semantic tokens, `next-themes`, Lucide React
- **Validation:** Zod
- **Backend & Database:** Supabase (PostgreSQL, Auth, SSR, Row Level Security)
- **Hosting:** Vercel (auto-deploys on push to `main`)
- **Testing:** Node native test runner (`node --test`)

---

## Security

- **PIN Hashing:** Salted `scrypt` hashing stored in a private `credentials` table (never readable by clients).
- **Brute-Force Protection:** Atomic failed-attempt counter with temporary lockout + dummy `scrypt` check for unknown usernames (prevents username enumeration).
- **Session Refresh:** `src/proxy.ts` automatically refreshes expiring Supabase auth tokens before protected Server Components render.
- **Database Isolation:** Strict Row Level Security (RLS) on every table, `SECURITY DEFINER` RPCs with fixed `search_path`, and `FOR UPDATE` row locking on financial mutations.
- **Server-Only Secrets:** Privileged modules import `server-only` so service-role keys never reach browser bundles.
- **Least Privilege:** No direct client mutations on financial tables, friendships, loans, or app settings — all writes go through validated PostgreSQL RPCs.

---

## Database Migrations

Located in `supabase/migrations/` (run in order):

| Migration | Purpose |
| --- | --- |
| `0001_phase2_auth_groups.sql` | Profiles, credentials, groups, members, atomic `create_group`, last-admin guard, admin-only invite codes |
| `0002_phase3_hangouts_expenses_settlements.sql` | Hangouts, expenses, splits, settlements, events, notifications, activity logs |
| `0003_grant_service_role_access.sql` | Least-privilege `service_role` grants on `profiles` and `credentials` |
| `0004_account_deletion.sql` | Safe self-service account deletion with balance & sole-admin checks |
| `0005_friends_system.sql` | Friendships table (soft-removal history), username search, request/accept RPCs |
| `0006_friends_hangouts.sql` | Friends-only hangouts (nullable `group_id` with strict type constraints) |
| `0007_personal_loans.sql` | Personal loans, acknowledgements, disputes, partial repayments with capacity locking |
| `0008_add_friend_to_group.sql` | Add accepted friends to a group without an invite code |
| `0009_fix_settlement_confirm_rpc.sql` | Fixes settlement confirmation timestamp & event types |
| `0010_auto_friends_in_groups.sql` | Auto-connects members inside the same group as accepted friends |
| `0011_edit_hangout_and_add_participants.sql` | Edit hangout details & add participants after creation |
| `0012_lifecycle_actions.sql` | Delete group, leave group, cancel pending loan, reverse expense |
| `0013_hangout_participant_only_visibility.sql` | RLS so members only see hangouts they joined or created |
| `0014_platform_admin.sql` | Owner-only `is_platform_admin` flag and `app_settings` table |
| `0015_admin_suite_and_feedback.sql` | Account suspension, maintenance mode, `feedback_reports`, and `admin_audit_logs` |

---

## Getting Started

### 1. Clone & install
```bash
git clone https://github.com/afeefzeed/groupsplit.git
cd groupsplit
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env.local` and fill in your Supabase credentials:
```bash
cp .env.example .env.local
```

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable (or anon) key |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** service role key (never expose to client) |
| `AUTH_DERIVATION_SECRET` | **Server-only** secret, minimum 32 characters |
| `NEXT_PUBLIC_APP_URL` | App URL (e.g., `http://localhost:3000`) |
| `NEXT_PUBLIC_DEFAULT_CURRENCY` | `LKR` |
| `GEMINI_API_KEY` | *(Optional, **server-only**)* Enables AI restaurant bill photo scanning via `/api/scan-bill` |

> Generate `AUTH_DERIVATION_SECRET` with:
> ```bash
> node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
> ```

### 3. Apply Supabase migrations
Link your Supabase project and push migrations `0001`–`0015`:
```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push --remote
```

### 4. Run locally
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

---

## Scripts & Verification

```bash
npm run dev      # Start local development server
npm test         # Run unit & SQL security invariant tests (59 tests)
npm run lint     # Run ESLint checks
npx tsc --noEmit # Run TypeScript strict type checking
npm run build    # Create optimized production build
npm run start    # Serve the production build locally
```

---

## Project Structure

```text
src/
├── proxy.ts               # Auth cookie refresh & route protection proxy
├── app/
│   ├── (app)/             # Authenticated routes (dashboard, friends, groups, hangouts, balances, loans, settlements, notifications, settings, admin)
│   ├── api/scan-bill/     # Optional Gemini bill photo scanner route
│   ├── auth/callback/     # Google OAuth PKCE callback
│   ├── login/             # Sign in page
│   ├── register/          # Registration page
│   ├── setup-pin/         # Mandatory PIN setup for Google sign-ins
│   └── forgot-pin/        # PIN recovery policy page
├── components/            # Feature UI components + reusable primitives (ui/, layout/)
└── lib/
    ├── auth/              # Session verification, PIN scrypt hashing, validation, actions
    ├── admin/             # Owner admin actions
    ├── data/              # Request-cached live Supabase ledger queries
    ├── domain/            # Pure LKR minor-unit math, splitting, balances, loans
    ├── expenses/          # Expense create & reverse actions
    ├── friends/           # Friend search & request actions
    ├── groups/            # Group CRUD, invite code & member actions
    ├── hangouts/          # Group & friends hangout actions
    ├── loans/             # Personal loan & repayment actions
    ├── settlements/       # Payment claim, confirm, reject & cancel actions
    ├── supabase/          # Browser, server, and server-only admin clients
    └── utils/             # Currency, Sri Lanka dates, initials, classNames
supabase/migrations/       # Ordered PostgreSQL migrations (0001–0015)
tests/                     # Automated security, math & SQL invariant tests
public/brand/              # GroupSplit SVG logo and symbol assets
docs/                      # Architecture & setup notes
```

---

## Documentation

- [Architecture & Database Overview](./docs/architecture.md)
- [Phase 2 Setup Notes](./docs/phase2-setup.md)
- [Environment Template](./.env.example)

---

<p align="center">
  © 2026 afeefzeed. All rights reserved.
</p>

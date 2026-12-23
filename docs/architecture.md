# GroupSplit Architecture & Planned Supabase Integration

## 1. Overview

GroupSplit is a **mobile-first** group expense-sharing web application built with **Next.js App Router**, **TypeScript (strict mode)**, **Tailwind CSS v4**, **Lucide React**, and **`next-themes`**.

GroupSplit helps friends manage shared expenses, outings, debts, and repayments in **LKR (Sri Lankan Rupees)**. Friends transfer money outside GroupSplit (cash or bank transfers arranged independently, often via WhatsApp). GroupSplit records **payment claims, confirmations, and notifications** — it does **not** process actual money transfers.

---

## 2. Layer Separation

| Layer | Path | Responsibility |
| --- | --- | --- |
| Routes & Layouts | `src/app/` | App Router pages, route groups (`(app)`), loading/404 boundaries |
| UI Primitives | `src/components/ui/` | Reusable design tokens (Button, Card, Badge, Input, Sheet, Skeleton, EmptyState, StatusIndicator) |
| App Shell & Nav | `src/components/layout/` | Desktop sidebar, mobile sticky header, mobile fixed bottom nav, theme provider & switcher |
| Feature UI | `src/components/dashboard/` | Dashboard preview sections consuming sample data |
| Constants | `src/lib/constants/` | Single source of truth for navigation items and icons |
| Sample Data | `src/lib/data/` | Clearly labelled static preview data in LKR (never persisted) |
| Domain Logic | `src/lib/domain/` | Planned balance aggregation and settlement simplification contracts |
| Database Layer | `src/lib/db/` | Planned Supabase table TypeScript row interfaces and env contract |
| Utilities | `src/lib/utils/` | `formatLKR`, `formatLKRParts`, and `cn` helper |
| Shared Types | `src/types/` | Cross-layer domain view types |

---

## 3. Design System & Theming

- **Brand Palette (Official — Obsidian Slate):**
  - `#0B0F14` (Obsidian Black — dark background / dark primary button ink)
  - `#24303E` (Deep Slate — dark surfaces / light primary brand accent)
  - `#64748B` (Cool Slate — muted text and secondary iconography)
  - `#CBD5E1` (Mist Slate — light borders / dark secondary text)
  - `#F8FAFC` (Ice White — light background / dark primary text & button)
- **Semantic Financial Palette:**
  - Positive / They Have to Give Me: Emerald (`--positive` / `--positive-soft`)
  - Negative / I Have to Give: Warm Rose/Coral (`--negative` / `--negative-soft`)
  - Pending / Warning: Amber (`--warning` / `--warning-soft`)
  - Neutral / Settled: Soft Pine-tinted Slate
- **Theme Persistence:** Managed by `next-themes` using the `class` attribute on `<html>`, mapped to Tailwind v4 `@custom-variant dark (&:where(.dark, .dark *));`.
- **Typography:** `Geist` for UI copy and `Geist Mono` for technical accents, with `tabular-nums` applied to every monetary amount.

---

## 4. Mobile-First Layout Strategy

- **Primary viewports:** `360×800`, `375×812`, `390×844`, `402×874`, `430×932`.
- **Navigation:**
  - Mobile (`< lg`): Sticky compact header + fixed 5-slot bottom navigation bar (`Home`, `Groups`, `Hangouts`, `Balances`, `More`) with `env(safe-area-inset-bottom)` padding. Tapping `More` opens a mobile bottom sheet with secondary routes (`Settlements`, `Settings`, `Login Preview`) and the Light/Dark/System switcher.
  - Desktop (`lg+`): Fixed left sidebar (`w-64`) with full workspace navigation, theme toggle, and profile footer.
- **Touch targets:** All interactive controls enforce at least `44px` (`min-h-11` / `h-11`) height/width.
- **Forms & Sheets:** Inputs use `16px` (`text-base`) font size to prevent unwanted iOS zoom on focus. Quick action previews open inside a mobile bottom sheet (`Sheet`) rather than a cramped desktop modal.

---

## 5. Confirmed Product Requirements

### 5.1 Group Management
- Users can belong to **multiple groups**.
- Each group has a **unique invitation code** used solely to join the group (never as an authentication credential).
- Group administrators can manage group membership (invite, remove, change roles).
- Each group has independent expenses and hangouts.

### 5.2 Member Registration & Authentication
- Every person has **one persistent GroupSplit account**.
- Existing members can join additional groups without creating duplicate accounts.
- Members create their **own PIN** during registration. Administrators must **never** create or assign PINs for other members.
- PINs must be **securely hashed** (stored in isolated `credentials` table, never exposed to client queries).
- Authentication must implement **rate limiting** and **protected server-validated sessions**.

### 5.3 Hangouts & Participant Selection
- Group members can create hangouts; each hangout belongs to one group.
- The creator explicitly selects participants (`hangout_participants`).
- Not every group member must participate; only selected participants share the outing's expenses.
- Non-participants must never be charged for that outing.

### 5.4 Expense Splitting & Precision
- **Equal splitting** is the default and required MVP behaviour.
- Each expense records the payer (`paid_by`) and divides equally among selected hangout participants.
- All monetary values are stored in **PostgreSQL integer minor units** (`bigint` cents: `LKR 100.00` → `10000`) to avoid floating-point drift.
- Remainder distribution ensures `SUM(expense_splits.share_lkr_minor) === expenses.amount_lkr_minor` with zero money created or lost.

### 5.5 Personal Balances
Every member has two consolidated cross-group views:
1. **I Have to Give** (amounts the member owes others)
2. **They Have to Give Me** (amounts others owe the member)

Each balance entry shows the outstanding amount, person involved, relevant group, relevant outing (when applicable), pending payment requests, and confirmed payment history.

### 5.6 Partial Payment & Confirmation System
GroupSplit does **not** process money transfers. There is **no** payment gateway, **no** bank integration, **no** receipt uploads, **no** transaction screenshot uploads, and **no** mandatory proof of payment.

#### Workflow
```mermaid
stateDiagram-v2
    [*] --> pending : Debtor taps "Mark as Paid" (0 < amount <= outstanding)
    pending --> confirmed : Creditor taps "Confirm Received"
    pending --> rejected : Creditor taps "Reject Payment"
    pending --> cancelled : Debtor cancels request
    confirmed --> reversed : Auditable reversal / adjustment (admin/mutual)
```

1. **Debtor claims payment:** Selects creditor, taps **Mark as Paid**, enters any positive amount up to the outstanding balance (supports partial and multiple partial payments, e.g., LKR 500 + LKR 1,000 against LKR 2,500).
2. **Creditor is notified:** Receives in-app notification: *"Afeef says they paid you LKR 500."*
3. **Creditor decides:**
   - **Confirm Received:** Reduces outstanding debt, updates both members' balances inside a PostgreSQL transaction, logs `settlement_events`, notifies debtor.
   - **Reject Payment:** Debt remains unchanged, records rejection event, notifies debtor.
   - **Pending:** Debt remains unchanged; displays pending status badge.

#### Security & Integrity Rules
- Members cannot silently delete another member's debt.
- Pending and rejected payment claims **never** affect balances.
- **Only the creditor** (`to_user_id`) can confirm receiving a payment.
- Confirmed payments remain permanently in transaction history.
- Prevent duplicate confirmations and concurrent balance corruption via **PostgreSQL transactions** with row-level locking (`SELECT ... FOR UPDATE`).
- Payment amounts cannot exceed the current outstanding debt (`amount_lkr_minor <= outstanding_lkr_minor`).
- Corrections must use **auditable reversal or adjustment records**, never destructive overwrites.

### 5.7 In-App Notifications
Planned triggers:
- New payment request (`payment_requested`)
- Payment confirmation (`payment_confirmed`)
- Payment rejection (`payment_rejected`)
- Payment request cancellation (`payment_cancelled`)
- Settlement updates (`settlement_updated`)

Browser push notifications are a future enhancement.

---

## 6. Planned Supabase Database Architecture

> **Not implemented in Phase 1.** No Supabase SDK is installed and no credentials exist in this repository. Never expose `SUPABASE_SERVICE_ROLE_KEY` to the browser.

### 6.1 Planned Entities (12 Tables)

TypeScript mirrors live in [`src/lib/db/schema.types.ts`](../src/lib/db/schema.types.ts).

| Table | Purpose & Ownership |
| --- | --- |
| `profiles` | Persistent public member profile linked 1:1 to `auth.users(id)` (`username` immutable unique, `display_name`, `avatar_url`, `default_currency`). |
| `credentials` | Isolated auth credentials (salted `scrypt` `pin_hash`, atomic `failed_attempts`, `locked_until`). Server-only via `service_role`; **deny-all for client roles**. |
| `groups` | Shared groups with unique CSPRNG 8+ char `invite_code`, `created_by` (`profiles.id`), and `default_currency` (`LKR`). Created strictly via atomic `create_group()` RPC. |
| `group_members` | Join table linking `profiles` and `groups` with `role` (`admin` / `member`). Guarded by `prevent_last_admin_loss` trigger and `transfer_group_ownership()` RPC. |
| `hangouts` | Outings belonging to one group (`status`: `open` / `settling` / `settled`). |
| `hangout_participants` | Explicit participants selected for a hangout. Only these members share hangout expenses. |
| `expenses` | Expense records with `paid_by`, `amount_lkr_minor`, `split_method` (`equal` MVP). |
| `expense_splits` | Per-participant owed shares (`share_lkr_minor`) summing strictly to `expenses.amount_lkr_minor`. |
| `settlements` | Payment claims & confirmed repayments (`from_user_id`, `to_user_id`, `amount_lkr_minor`, `status`: `pending` / `confirmed` / `rejected` / `cancelled` / `reversed`). |
| `settlement_events` | Immutable state-transition & audit log for every settlement action (claim, confirm, reject, cancel, reverse). |
| `notifications` | Per-user in-app notifications linked to settlements/groups/hangouts with `read_at`. |
| `activity_logs` | Immutable audit feed of group, hangout, expense, and settlement mutations. |

### 6.2 Entity Relationship Diagram

```mermaid
erDiagram
    PROFILES ||--|| CREDENTIALS : "secures"
    PROFILES ||--o{ GROUP_MEMBERS : "joins"
    GROUPS ||--o{ GROUP_MEMBERS : "has"
    PROFILES ||--o{ GROUPS : "creates"
    GROUPS ||--o{ HANGOUTS : "contains"
    HANGOUTS ||--o{ HANGOUT_PARTICIPANTS : "includes"
    PROFILES ||--o{ HANGOUT_PARTICIPANTS : "attends"
    GROUPS ||--o{ EXPENSES : "tracks"
    HANGOUTS ||--o{ EXPENSES : "groups (optional)"
    PROFILES ||--o{ EXPENSES : "pays"
    EXPENSES ||--o{ EXPENSE_SPLITS : "splits into"
    PROFILES ||--o{ EXPENSE_SPLITS : "owes share"
    GROUPS ||--o{ SETTLEMENTS : "records"
    HANGOUTS ||--o{ SETTLEMENTS : "references (optional)"
    PROFILES ||--o{ SETTLEMENTS : "from / to"
    SETTLEMENTS ||--o{ SETTLEMENT_EVENTS : "audits"
    PROFILES ||--o{ NOTIFICATIONS : "receives"
    GROUPS ||--o{ ACTIVITY_LOGS : "logs"
```

### 6.3 Access Control & Supabase RLS Plan
- **`credentials`:** RLS enabled with **deny-all** for `anon`/`authenticated`; accessed exclusively by server-side auth RPC/Edge/Route Handler with rate limiting.
- **`users`:** Users can read profiles of members sharing a group with them; can update only their own profile (`id = auth.uid()`).
- **`groups` / `group_members`:** Readable only by group members; membership management restricted to `role = 'admin'`. `groups.invite_code` is **excluded from `authenticated` `SELECT` grants** so regular members can never retrieve it via Supabase queries or API responses. Only admins can view or rotate it via `get_group_invite_code()` / `rotate_group_invite_code()`. Joining via `join_group_by_invite_code()` remains available to any authenticated user with a valid code.
- **`hangouts` / `hangout_participants` / `expenses` / `expense_splits`:** Readable/insertable only by active members of the owning `group_id`. Non-deletable by non-owners; financial corrections use reversal records.
- **`settlements`:** Insertable by debtor (`from_user_id = auth.uid()`) via transactional RPC that validates `amount_lkr_minor <= outstanding`. Confirm/reject updates permitted **only** by creditor (`to_user_id = auth.uid()`). Cancel permitted only by debtor while `status = 'pending'`.
- **`settlement_events` / `activity_logs`:** Append-only via database triggers/RPCs; readable by relevant group members; no client `UPDATE` or `DELETE`.
- **`notifications`:** Readable and markable-as-read **only** by `recipient_user_id = auth.uid()`.

### 6.4 Key Constraints & Indexes
- `UNIQUE (invite_code)` on `groups`.
- `UNIQUE (group_id, user_id)` on `group_members`.
- `UNIQUE (hangout_id, user_id)` on `hangout_participants`.
- `CHECK (amount_lkr_minor > 0)` on `expenses` and `settlements`.
- `CHECK (share_lkr_minor >= 0)` on `expense_splits`.
- `CHECK (from_user_id <> to_user_id)` on `settlements`.
- Indexes on `expenses (group_id, incurred_on DESC)`, `expense_splits (user_id)`, `settlements (group_id, status)`, `settlements (to_user_id, status)`, `notifications (recipient_user_id, read_at)`, and `activity_logs (group_id, created_at DESC)`.

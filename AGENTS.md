<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## GroupSplit Project Conventions

### Engineering & Design Rules
- **Mobile-first is mandatory:** Mobile is the PRIMARY platform; desktop is secondary. Design every screen starting at `360px` width and verify at `360×800`, `375×812`, `390×844`, `402×874`, and `430×932`. Use single-column stacks on small screens, `min-h-11` (`44px`) touch targets, `pb-safe` / `pt-safe` safe-area padding, and the reusable `Sheet` component (bottom sheet on mobile) instead of cramped centered modals.
- **Currency:** Default currency is `LKR` (Sri Lankan Rupees). Use `formatLKR` / `formatLKRParts` from `src/lib/utils/currency.ts` and apply `tabular-nums` to all monetary figures. Store monetary amounts in integer minor units (cents) in PostgreSQL.
- **Theming:** Use semantic Tailwind tokens backed by CSS custom properties in `src/app/globals.css` (`bg-background`, `bg-card`, `text-foreground`, `bg-brand`, `text-positive`, `text-negative`, etc.). Never hardcode light-only colors. Support both light and dark modes persistently via `next-themes`.
- **Phase separation:**
  - Keep sample preview data isolated inside `src/lib/data/sample-data.ts` and clearly labelled as sample data in the UI.
  - Keep business logic inside `src/lib/domain/` and database contracts inside `src/lib/db/`.
  - Do not mix real credentials or secrets into code. Use `.env.local` based on `.env.example`. Never expose service-role keys to the browser.
- **Architecture:**
  - Routes live in `src/app/`.
  - Design system primitives live in `src/components/ui/`.
  - Navigation/shell components live in `src/components/layout/`.
  - Feature sections live in `src/components/<feature>/`.
- **Verification before completion:** Always run `npm run lint`, `npx tsc --noEmit`, and `npm run build`.

### Confirmed Product Requirements (Phase 2+ Scope)

1. **Group Management**
   - Users can belong to multiple groups.
   - Each group has a unique invitation code; members can join using invitation codes.
   - Group administrators can manage group membership.
   - Each group has independent expenses and hangouts.

2. **Member Registration & Authentication**
   - Every person has one persistent GroupSplit account (no duplicate accounts when joining additional groups).
   - Members create their own PIN during registration; administrators must never create or assign PINs for other members.
   - PINs must be securely hashed, with rate limiting and protected sessions.
   - Group invitation codes are NOT authentication credentials.

3. **Hangouts**
   - Group members can create hangouts belonging to one group.
   - The creator selects specific participants; not every group member must participate.
   - Only selected participants share the outing expenses; non-participants must never be charged.

4. **Expense Splitting**
   - Equal splitting is the default and required MVP behaviour.
   - Every expense records who paid and divides equally among selected hangout participants.
   - Use accurate LKR calculations in integer minor units (cents) and handle rounding remainders without losing or creating money.

5. **Personal Balances**
   - Every member has two primary cross-group views: **I Have to Give** and **They Have to Give Me**.
   - Display outstanding amount, person involved, relevant group, relevant outing (when applicable), pending payment requests, and confirmed payment history.

6. **Partial Payment & Confirmation System (No Money Movement)**
   - Friends settle outside GroupSplit (cash or bank transfers arranged independently).
   - **No** payment gateway, **no** bank integration, **no** receipt uploads, **no** transaction screenshot uploads, and **no** mandatory proof of payment.
   - Debtors tap **Mark as Paid** and enter any positive amount up to the outstanding balance (supports partial payments and multiple partial payments against the same debt).
   - Creditors receive an in-app notification (e.g., *"Afeef says they paid you LKR 500."*) and choose **Confirm Received** or **Reject Payment**.
   - Pending and rejected claims MUST NOT affect balances. Only the creditor can confirm receiving a payment.
   - Confirmed payments reduce the outstanding debt, remain in immutable history, prevent duplicate confirmations and race conditions (via PostgreSQL transactions), and never exceed the outstanding balance.
   - Corrections must use auditable reversal/adjustment records. Members cannot silently delete another member's debt.

7. **Notifications & Audit Trail**
   - In-app notifications for: new payment requests, payment confirmations, payment rejections, payment request cancellations, and settlement updates.
   - Browser push notifications may be considered as a future enhancement.
   - All financial mutations must be logged in `activity_logs` and `settlement_events`.

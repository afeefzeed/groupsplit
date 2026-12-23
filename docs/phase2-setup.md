# GroupSplit — Phase 2 Supabase Setup & Deployment Guide

## 1. Environment Variables

Copy `.env.example` to `.env.local` and fill in your Supabase project values:

```env
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-public-key>
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
AUTH_DERIVATION_SECRET=<32+-random-bytes-hex>
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_DEFAULT_CURRENCY=LKR
```

Generate `AUTH_DERIVATION_SECRET` locally with:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

> **Security Warning:** Never prefix `SUPABASE_SERVICE_ROLE_KEY` or `AUTH_DERIVATION_SECRET` with `NEXT_PUBLIC_`, and never commit `.env.local`.

## 2. Database Migration

Apply [`supabase/migrations/0001_phase2_auth_groups.sql`](../supabase/migrations/0001_phase2_auth_groups.sql) to your Supabase PostgreSQL project using the Supabase SQL Editor or CLI:

```bash
supabase db push
```

The migration creates:
- `public.profiles` (linked 1:1 to `auth.users`, unique lowercase `username`)
- `public.credentials` (isolated server-only scrypt `pin_hash`, `failed_attempts`, `locked_until`; RLS deny-all for client roles)
- `public.groups` (unique `invite_code`, default `LKR`)
- `public.group_members` (`admin` / `member`, unique `(group_id, user_id)`)
- `public.is_group_member(uuid)` and `public.is_group_admin(uuid)` `SECURITY DEFINER` helpers
- `public.join_group_by_invite_code(text)` transactional RPC for joining existing groups without creating duplicate accounts

## 3. Supabase Auth Settings

- Enable **Email** provider (GroupSplit maps usernames to synthetic non-routable `<username>@users.groupsplit.local` emails server-side, confirmed automatically via admin API).
- Disable public anonymous sign-ins.
- Keep email confirmations disabled for synthetic internal emails since `registerAction` sets `email_confirm: true` explicitly.

## 4. Vercel Deployment Checklist

1. Add all 4 required environment variables in **Vercel Project Settings → Environment Variables** (`SUPABASE_SERVICE_ROLE_KEY` and `AUTH_DERIVATION_SECRET` set for Server/Production/Preview only).
2. Ensure the production domain is listed in **Supabase Auth → URL Configuration**.
3. For multi-region rate limiting at scale, pair `public.credentials` durable lockout with Upstash Redis / Vercel KV in `src/lib/auth/rate-limit.ts`.

-- ===========================================================================
-- GroupSplit Migration 0016: One-Time PIN Recovery Codes
-- ===========================================================================
-- Security guarantees:
--   1. Only keyed SHA-256 hashes are stored — plaintext codes are NEVER saved.
--   2. Deny-all RLS to anon & authenticated clients; accessed strictly by
--      server-only actions via `service_role`.
--   3. Each code can only be used ONCE (`used_at` is set atomically).
-- ===========================================================================

create table if not exists public.recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  code_hash text not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists recovery_codes_user_unused_idx
  on public.recovery_codes (user_id)
  where used_at is null;

alter table public.recovery_codes enable row level security;
revoke all on table public.recovery_codes from public, anon, authenticated;
grant select, insert, update, delete on table public.recovery_codes to service_role;

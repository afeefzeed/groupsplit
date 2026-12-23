-- GroupSplit Migration 0003: Least-privilege service_role grants
-- Grants ONLY the table privileges actually used by server-side auth actions
-- (`src/lib/auth/actions.ts`) on `public.profiles` and `public.credentials`.
--
-- Does NOT alter RLS, policies, anon/authenticated permissions, or any other table.

grant select, insert on table public.profiles to service_role;
grant select, insert, update on table public.credentials to service_role;

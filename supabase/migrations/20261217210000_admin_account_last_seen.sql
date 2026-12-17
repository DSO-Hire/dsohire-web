-- ─────────────────────────────────────────────────────────────────────────
-- 20261217210000_admin_account_last_seen.sql
--
-- "Last sign-in" only moves when someone types their login, so an employer
-- who stays signed in for weeks looks inactive. A signed-in browser renews
-- its session about once an hour while it's in use, so the newest renewal is
-- when the person was last here (accurate to about an hour).
--
-- Service role only: it returns account ids and times, nothing else, and is
-- read by /admin/accounts behind the admin gate.
-- ─────────────────────────────────────────────────────────────────────────

create or replace function public.admin_account_last_seen()
returns table (user_id uuid, last_seen_at timestamptz)
language sql
stable
security definer
set search_path to ''
as $$
  select s.user_id,
         max(greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'utc'))
  from auth.sessions s
  group by s.user_id
$$;

revoke all on function public.admin_account_last_seen() from public, anon, authenticated;
grant execute on function public.admin_account_last_seen() to service_role;

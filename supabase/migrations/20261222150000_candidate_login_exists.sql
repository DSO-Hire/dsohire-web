-- Does this email already belong to a candidate account?
--
-- An account's email lives in auth.users; candidates.email is empty for most
-- account holders. The guest apply form compared against candidates.email, so
-- members applying as guests got a second profile. This answers yes or no only,
-- and only for the server (service_role). Employer logins and guests are not
-- candidate accounts, so they return false.
create or replace function public.candidate_login_exists(p_email text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select exists (
    select 1
    from auth.users u
    join public.candidates c on c.auth_user_id = u.id
    -- Supabase stores login emails in lower case, so this uses its index.
    where u.email = lower(btrim(p_email))
      and not c.is_guest
  );
$$;

revoke all on function public.candidate_login_exists(text) from public, anon, authenticated;
grant execute on function public.candidate_login_exists(text) to service_role;

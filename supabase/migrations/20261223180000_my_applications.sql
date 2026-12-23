-- Candidates get their own view of their applications. Step 1 of 2.
--
-- The applications row serves two audiences. This gives the candidate side
-- its own door: only their rows, only the columns that are theirs.
--
-- 1. my_application_ids() / my_applied_job_ids(): whose application is this?
-- 2. my_applications: what a candidate may read about it.
-- 3. withdraw_my_application(): the one change to the pipeline they can make.
-- 4. Every rule that asked "is this the candidate's application?" by reading
--    the applications table now asks (1) instead. Office rules do not change.
--
-- Safe to apply before the code ships: the old code keeps working. Step 2
-- (20261223181000) goes in after the new code is live.

-- ── 1. Whose application is this? ──────────────────────────────────────────
create function public.my_application_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select a.id
    from public.applications a
    join public.candidates c on c.id = a.candidate_id
   where c.auth_user_id = (select auth.uid());
$$;

create function public.my_applied_job_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select a.job_id
    from public.applications a
    join public.candidates c on c.id = a.candidate_id
   where c.auth_user_id = (select auth.uid());
$$;

-- anon needs these too: the rules below also run for signed-out requests,
-- where they return nothing.
revoke all on function public.my_application_ids() from public;
revoke all on function public.my_applied_job_ids() from public;
grant execute on function public.my_application_ids() to anon, authenticated, service_role;
grant execute on function public.my_applied_job_ids() to anon, authenticated, service_role;

-- ── 2. What a candidate may read ───────────────────────────────────────────
-- Runs as its owner on purpose (that is what lets it stand in for the table),
-- so the where clause is the lock. A new column on applications stays office
-- only until someone adds it here. updated_at is left out because it moves
-- whenever the office touches the card.
create view public.my_applications
with (security_barrier = true, security_invoker = false)
as
  select a.id,
         a.job_id,
         a.candidate_id,
         a.cover_letter,
         a.resume_url,
         a.source,
         a.created_at,
         a.hidden_at,
         a.withdrawn_at,
         a.self_reported_status,
         a.affiliation_revealed,
         a.resume_fit,
         a.resume_parse,
         a.resume_parse_status,
         a.resume_parsed_at
    from public.applications a
   where a.candidate_id in (
           select c.id from public.candidates c
            where c.auth_user_id = (select auth.uid())
         );

comment on view public.my_applications is
  'The signed-in candidate''s own applications, candidate-safe columns only. Read-only.';

-- A simple view can be written through, so take everything away first.
revoke all on public.my_applications from public, anon, authenticated;
grant select on public.my_applications to authenticated, service_role;

-- ── 3. Withdraw ────────────────────────────────────────────────────────────
-- Runs in the candidate's own session, so the stage history still says the
-- candidate did it.
create function public.withdraw_my_application(p_application_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_dso_id   uuid;
  v_kind     text;
  v_stage_id uuid;
begin
  select j.dso_id, s.kind
    into v_dso_id, v_kind
    from public.applications a
    join public.candidates c on c.id = a.candidate_id
    join public.jobs j on j.id = a.job_id
    join public.dso_pipeline_stages s on s.id = a.stage_id
   where a.id = p_application_id
     and c.auth_user_id = (select auth.uid())
     for update of a;
  if not found then
    return 'not_found';
  end if;
  if v_kind = 'withdrawn' then
    return 'already_withdrawn';
  end if;

  select id into v_stage_id
    from public.dso_pipeline_stages
   where dso_id = v_dso_id and kind = 'withdrawn' and is_default
   limit 1;
  if v_stage_id is null then
    return 'no_stage';
  end if;

  update public.applications
     set stage_id = v_stage_id, withdrawn_at = now()
   where id = p_application_id;
  return 'ok';
end;
$$;
revoke all on function public.withdraw_my_application(uuid) from public, anon;
grant execute on function public.withdraw_my_application(uuid) to authenticated, service_role;

-- ── 4. Rules that check for the candidate's own application ────────────────
alter policy "EEO: candidate read own" on public.application_eeo_responses
  using (application_id in (select public.my_application_ids()));
alter policy "EEO: candidate insert own" on public.application_eeo_responses
  with check (application_id in (select public.my_application_ids()));
alter policy "EEO: candidate update own" on public.application_eeo_responses
  using (application_id in (select public.my_application_ids()))
  with check (application_id in (select public.my_application_ids()));

alter policy "Answers: candidate read own" on public.application_question_answers
  using (application_id in (select public.my_application_ids()));
alter policy "Answers: candidate insert own" on public.application_question_answers
  with check (application_id in (select public.my_application_ids()));
alter policy "Answers: candidate update own" on public.application_question_answers
  using (application_id in (select public.my_application_ids()))
  with check (application_id in (select public.my_application_ids()));

alter policy "App verifications: candidate read own" on public.application_verifications
  using (application_id in (select public.my_application_ids()));
alter policy "App verifications: candidate insert own" on public.application_verifications
  with check (application_id in (select public.my_application_ids()));
alter policy "App verifications: candidate update own" on public.application_verifications
  using (application_id in (select public.my_application_ids()))
  with check (application_id in (select public.my_application_ids()));

alter policy "AVC: candidate read own" on public.application_verification_credentials
  using (exists (
    select 1 from public.application_verifications av
     where av.id = application_verification_credentials.application_verification_id
       and av.application_id in (select public.my_application_ids())));
alter policy "AVC: candidate insert own" on public.application_verification_credentials
  with check (exists (
    select 1 from public.application_verifications av
     where av.id = application_verification_credentials.application_verification_id
       and av.application_id in (select public.my_application_ids())));
alter policy "AVC: candidate delete own" on public.application_verification_credentials
  using (exists (
    select 1 from public.application_verifications av
     where av.id = application_verification_credentials.application_verification_id
       and av.application_id in (select public.my_application_ids())));

alter policy "Candidates manage their own withdraw reasons" on public.application_withdraw_reasons
  using (application_id in (select public.my_application_ids()))
  with check (application_id in (select public.my_application_ids()));

alter policy "Application participants read messages" on public.application_messages
  using (
    application_id in (select public.my_application_ids())
    or exists (
      select 1 from public.applications a
       where a.id = application_messages.application_id
         and public.user_can_access_job(a.job_id)));
alter policy "Application participants insert their own messages" on public.application_messages
  with check (
    sender_user_id = auth.uid()
    and (
      application_id in (select public.my_application_ids())
      or exists (
        select 1 from public.applications a
         where a.id = application_messages.application_id
           and public.user_can_access_job(a.job_id))));

alter policy "Application participants read attachments" on public.application_message_attachments
  using (exists (
    select 1 from public.application_messages m
     where m.id = application_message_attachments.message_id
       and (
         m.application_id in (select public.my_application_ids())
         or exists (
           select 1 from public.applications a
             join public.jobs j on j.id = a.job_id
             join public.dso_users du on du.dso_id = j.dso_id
            where a.id = m.application_id
              and du.auth_user_id = auth.uid()))));
alter policy "Application participants insert attachments" on public.application_message_attachments
  with check (
    uploaded_by_user_id = auth.uid()
    and exists (
      select 1 from public.application_messages m
       where m.id = application_message_attachments.message_id
         and (
           m.application_id in (select public.my_application_ids())
           or exists (
             select 1 from public.applications a
               join public.jobs j on j.id = a.job_id
               join public.dso_users du on du.dso_id = j.dso_id
              where a.id = m.application_id
                and du.auth_user_id = auth.uid()))));

alter policy "Job attachments: applicant read all" on public.job_attachments
  using (job_id in (select public.my_applied_job_ids()));

-- Files. Folder names are compared as text, so an odd file name can't error.
alter policy "Job attachments storage: applicant read" on storage.objects
  using (
    bucket_id = 'job-attachments'
    and split_part(name, '/', 1) in (select j::text from public.my_applied_job_ids() j));
alter policy "Participants read their thread attachment objects" on storage.objects
  using (
    bucket_id = 'application-message-attachments'
    and (
      split_part(name, '/', 1) in (select i::text from public.my_application_ids() i)
      or exists (
        select 1 from public.applications a
          join public.jobs j on j.id = a.job_id
          join public.dso_users du on du.dso_id = j.dso_id
         where a.id::text = split_part(objects.name, '/', 1)
           and du.auth_user_id = auth.uid())));
alter policy "Participants upload thread attachment objects" on storage.objects
  with check (
    bucket_id = 'application-message-attachments'
    and (
      split_part(name, '/', 1) in (select i::text from public.my_application_ids() i)
      or exists (
        select 1 from public.applications a
          join public.jobs j on j.id = a.job_id
          join public.dso_users du on du.dso_id = j.dso_id
         where a.id::text = split_part(objects.name, '/', 1)
           and du.auth_user_id = auth.uid())));

notify pgrst, 'reload schema';

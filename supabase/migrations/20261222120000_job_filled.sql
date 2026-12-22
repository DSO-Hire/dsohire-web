-- ─────────────────────────────────────────────────────────────────────────
-- Filled jobs (Cam, Dec 22, 2026)
--
-- 1. jobs.filled_at / filled_source: when a job was filled and, if the
--    customer chose to say, where the hire came from.
-- 2. job_fill_notices: one row per applicant the customer chose to tell.
--    notified_at is set once they have been told, so the health check can
--    catch a send that died, and a later close-out doesn't email them twice.
-- 3. Founder alerts when a job is filled, paused or deleted, whatever code
--    path did it. Same trigger as the existing "job live" alert.
-- 4. check_application_health(): a notice that never went out is BROKEN.
-- ─────────────────────────────────────────────────────────────────────────

alter table public.jobs
  add column if not exists filled_at timestamptz,
  add column if not exists filled_source text;

alter table public.jobs drop constraint if exists jobs_filled_source_check;
alter table public.jobs add constraint jobs_filled_source_check
  check (filled_source is null or filled_source in
    ('dso_hire', 'other_site', 'referral', 'internal', 'other'));

comment on column public.jobs.filled_source is
  'Optional answer to "where did you find your hire?" in the mark-filled dialog. Null = skipped. Never shown to candidates.';

create table if not exists public.job_fill_notices (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  dso_id uuid not null references public.dsos(id) on delete cascade,
  filled_at timestamptz not null,
  message text not null check (char_length(message) between 1 and 2000),
  sent_by uuid,
  created_at timestamptz not null default now(),
  notified_at timestamptz,
  unique (application_id, filled_at)
);

create index if not exists job_fill_notices_pending_idx
  on public.job_fill_notices (created_at) where notified_at is null;
create index if not exists job_fill_notices_job_idx
  on public.job_fill_notices (job_id);

-- Service role only: RLS on, no policies.
alter table public.job_fill_notices enable row level security;
revoke all on public.job_fill_notices from anon, authenticated;
grant all on public.job_fill_notices to service_role;

-- ── Founder alerts: live, filled, paused, deleted ──────────────────────────
create or replace function public.trg_founder_alert_job() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_open integer := 0;
  v_hired integer := 0;
  v_stamp text := to_char(clock_timestamp(), 'YYYYMMDDHH24MISSMS');
begin
  -- Deleted (soft delete also flips status to archived, so this comes first).
  -- A draft nobody ever saw isn't news.
  if tg_op = 'UPDATE' and new.deleted_at is not null then
    if old.deleted_at is null and old.status <> 'draft' then
      select name into v_name from dsos where id = new.dso_id;
      perform enqueue_founder_alert('job_deleted', 'job_deleted:' || new.id, new.dso_id,
        jsonb_build_object('dso_name', v_name, 'job_id', new.id, 'title', new.title,
          'confidential', new.confidential, 'from_status', old.status));
    end if;
    return new;
  end if;
  if new.deleted_at is not null then return new; end if;
  if tg_op = 'UPDATE' and old.status = new.status then return new; end if;

  if new.status = 'active' then
    select name into v_name from dsos where id = new.dso_id;
    perform enqueue_founder_alert('job_posted', 'job_posted:' || new.id, new.dso_id,
      jsonb_build_object('dso_name', v_name, 'job_id', new.id, 'title', new.title,
        'confidential', new.confidential));

  elsif tg_op = 'UPDATE' and new.status = 'filled' then
    select name into v_name from dsos where id = new.dso_id;
    select count(*) filter (where s.kind not in ('hired', 'rejected', 'withdrawn')),
           count(*) filter (where s.kind = 'hired')
      into v_open, v_hired
      from applications a join dso_pipeline_stages s on s.id = a.stage_id
     where a.job_id = new.id;
    -- Stamped, so a job reopened and filled again alerts again.
    perform enqueue_founder_alert('job_filled', 'job_filled:' || new.id || ':' || v_stamp,
      new.dso_id,
      jsonb_build_object('dso_name', v_name, 'job_id', new.id, 'title', new.title,
        'confidential', new.confidential, 'open_applicants', v_open,
        'hired_here', v_hired, 'filled_source', new.filled_source));

  elsif tg_op = 'UPDATE' and new.status = 'paused' and old.status = 'active' then
    select name into v_name from dsos where id = new.dso_id;
    perform enqueue_founder_alert('job_paused', 'job_paused:' || new.id || ':' || v_stamp,
      new.dso_id,
      jsonb_build_object('dso_name', v_name, 'job_id', new.id, 'title', new.title,
        'confidential', new.confidential, 'auto_reason', new.auto_paused_reason));
  end if;
  return new;
exception when others then
  -- An alert must never break the write that caused it.
  raise warning 'trg_founder_alert_job failed: %', sqlerrm;
  return new;
end $$;

-- ── Health check: same as 20261217230000, plus job_filled_notice ───────────
create or replace function public.check_application_health()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r record;
  before_count integer;
  after_count integer;
begin
  select count(*) into before_count from founder_alerts where kind = 'broken';

  for r in
    with recent as (
      select a.id, a.candidate_id, a.created_at, a.resume_url, j.id as job_id,
             j.title, j.dso_id, d.name as dso_name
      from applications a
      join jobs j on j.id = a.job_id
      join dsos d on d.id = j.dso_id
    )
    -- The applicant's confirmation
    select 'applicant_confirmation' as chk, x.id::text as ref, x.*
    from recent x
    where x.created_at between now() - interval '3 days' and now() - interval '10 minutes'
      and not exists (
        select 1 from email_log e
        where e.related_candidate_id = x.candidate_id
          and e.template like 'candidate.application_received%'
          and e.status in ('sent', 'delivered')
          and e.created_at >= x.created_at - interval '1 minute')
    union all
    -- The office's "new application" email
    select 'employer_notice', x.id::text, x.*
    from recent x
    where x.created_at between now() - interval '3 days' and now() - interval '10 minutes'
      and not exists (
        select 1 from email_log e
        where e.related_dso_id = x.dso_id
          and e.template = 'employer.new_application'
          and e.status in ('sent', 'delivered')
          and e.created_at >= x.created_at - interval '1 minute')
      and not exists (
        select 1 from notification_dispatch_log n
        join dso_users u on u.auth_user_id = n.user_id and u.dso_id = x.dso_id
        where n.event_kind = 'employer.new_application'
          and n.status like 'suppressed%'
          and n.dispatched_at >= x.created_at - interval '1 minute')
    union all
    -- Messages still unsent after the retries have had a chance
    select case when m.sender_role = 'employer' then 'message_to_candidate'
                else 'message_to_employer' end, m.id::text, x.*
    from application_messages m
    join recent x on x.id = m.application_id
    where m.kind = 'text' and m.notified_at is null and m.read_at is null
      and m.deleted_at is null
      and m.created_at between now() - interval '3 days' and now() - interval '20 minutes'
    union all
    -- Offered interview times
    select 'interview_offer', p.id::text, x.*
    from interview_proposals p
    join recent x on x.id = p.application_id
    where p.status <> 'cancelled'
      and p.created_at between now() - interval '3 days' and now() - interval '10 minutes'
      and not exists (
        select 1 from email_log e
        where e.related_candidate_id = x.candidate_id
          and e.template = 'candidate.interview_proposed'
          and e.status in ('sent', 'delivered')
          and e.created_at >= p.created_at - interval '1 minute')
    union all
    -- "This job is filled" notices the office asked for that never went out
    select 'job_filled_notice', n.id::text, x.*
    from job_fill_notices n
    join recent x on x.id = n.application_id
    where n.notified_at is null
      and n.created_at between now() - interval '3 days' and now() - interval '10 minutes'
    union all
    -- Bounces and failures on anything tied to an applicant
    select 'email_failed', e.id::text, x.*
    from email_log e
    join lateral (
      select * from recent y where y.candidate_id = e.related_candidate_id
      order by y.created_at desc limit 1
    ) x on true
    where e.status in ('failed', 'bounced')
      and e.created_at > now() - interval '3 days'
    union all
    -- The resume file itself
    select 'resume_missing', x.id::text, x.*
    from recent x
    where x.resume_url is not null
      and x.created_at > now() - interval '3 days'
      and not exists (
        select 1 from storage.objects o
        where o.bucket_id = 'resumes' and o.name = x.resume_url)
  loop
    perform enqueue_founder_alert(
      'broken', 'broken:' || r.chk || ':' || r.ref, r.dso_id,
      jsonb_build_object('check', r.chk, 'dso_name', r.dso_name, 'title', r.title,
                         'job_id', r.job_id, 'application_id', r.id));
  end loop;

  select count(*) into after_count from founder_alerts where kind = 'broken';
  return after_count - before_count;
end;
$$;

revoke all on function public.check_application_health() from public, anon, authenticated;
grant execute on function public.check_application_health() to service_role;

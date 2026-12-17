-- ─────────────────────────────────────────────────────────────────────────
-- Application health: make sure each step reaches the other side.
--
-- 1. application_messages.notified_at: set when the recipient has been
--    emailed. Unset messages are retried for 3 days (lib/messages/notify.ts).
-- 2. check_application_health(): queues a founder alert for any step in the
--    last 3 days that didn't go through. It reads statuses and timestamps
--    only. Alerts never carry names, emails, message text, answers or resumes.
-- ─────────────────────────────────────────────────────────────────────────

alter table public.application_messages
  add column if not exists notified_at timestamptz;

comment on column public.application_messages.notified_at is
  'When the recipient was emailed about this message (or had that email turned off). Null after a few minutes means the email failed and will be retried.';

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

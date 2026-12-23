-- Candidates hear about real events, not card moves.
--
-- Before this, every stage move emailed the candidate within seconds. A card
-- dropped on Offer and pulled back four seconds later sent two emails.
--
-- 1. stage_settle_queue: a move waits here until the card has been still for
--    10 minutes. Another move restarts the clock; moving back cancels it.
-- 2. candidate_notices: what a candidate has been told. One "being reviewed"
--    notice ever, and the office's own choice about telling a rejected person.
-- 3. candidate_visible_kinds(): the one answer to "what status may this
--    candidate see?", built from things that really happened to them.
-- 4. A minute timer that wakes the site only when something is due.
-- 5. Health check: the founder hears about an update that got stuck.
-- 6. Stage history is for the office only.
--
-- Safe to apply before the code ships: the old code ignores all of it.

-- ── 1. Moves waiting to settle ─────────────────────────────────────────────
create table public.stage_settle_queue (
  application_id uuid primary key references public.applications(id) on delete cascade,
  dso_id         uuid not null references public.dsos(id) on delete cascade,
  -- Where the card was before the first move of this burst, and where it is now.
  from_stage_id  uuid not null references public.dso_pipeline_stages(id) on delete cascade,
  to_stage_id    uuid not null references public.dso_pipeline_stages(id) on delete cascade,
  due_at         timestamptz not null,
  claim          uuid,
  claimed_at     timestamptz,
  attempts       integer not null default 0,
  created_at     timestamptz not null default now()
);
create index stage_settle_queue_due_idx on public.stage_settle_queue (due_at);
alter table public.stage_settle_queue enable row level security;
revoke all on public.stage_settle_queue from anon, authenticated;
grant all on public.stage_settle_queue to service_role;

-- ── 2. What the candidate has been told ────────────────────────────────────
create table public.candidate_notices (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  dso_id         uuid not null references public.dsos(id) on delete cascade,
  kind           text not null check (kind in ('reviewed', 'rejection')),
  -- Rejections only: how the office chose to tell them.
  choice         text check (choice in ('email', 'self', 'later')),
  message        text check (message is null or char_length(message) <= 4000),
  send_at        timestamptz,
  -- Set when the candidate has been told (emailed, or the office says it did).
  told_at        timestamptz,
  claim          uuid,
  claimed_at     timestamptz,
  attempts       integer not null default 0,
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (application_id, kind),
  check ((kind = 'rejection') = (choice is not null)),
  check (choice is distinct from 'email' or (message is not null and send_at is not null))
);
create index candidate_notices_due_idx on public.candidate_notices (send_at)
  where choice = 'email' and told_at is null;
create index candidate_notices_dso_idx on public.candidate_notices (dso_id);
alter table public.candidate_notices enable row level security;
revoke all on public.candidate_notices from anon, authenticated;
grant select on public.candidate_notices to authenticated;
grant all on public.candidate_notices to service_role;

-- The office reads its own. Candidates have no policy on purpose: "decided to
-- reject, not told yet" is exactly what they must not find out this way.
create policy "candidate_notices: office read" on public.candidate_notices
  for select to authenticated
  using (exists (
    select 1 from public.applications a
    where a.id = candidate_notices.application_id
      and public.user_can_access_job(a.job_id)
      and not exists (
        select 1 from public.candidates c
        where c.id = a.candidate_id and c.auth_user_id = (select auth.uid()))));

-- Everyone already past New was told by the old emails.
insert into public.candidate_notices (application_id, dso_id, kind, told_at)
select a.id, j.dso_id, 'reviewed', a.stage_entered_at
from public.applications a
join public.jobs j on j.id = a.job_id
join public.dso_pipeline_stages s on s.id = a.stage_id
where s.kind <> 'open';

insert into public.candidate_notices (application_id, dso_id, kind, choice, told_at)
select a.id, j.dso_id, 'rejection', 'self', a.stage_entered_at
from public.applications a
join public.jobs j on j.id = a.job_id
join public.dso_pipeline_stages s on s.id = a.stage_id
where s.kind = 'rejected';

-- ── Every stage move passes through here, whichever screen it came from ────
create or replace function public.track_candidate_updates()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_old_kind text;
  v_new_kind text;
  v_dso_id   uuid;
  v_uid      uuid := auth.uid();
  v_office   boolean;
begin
  if new.stage_id is not distinct from old.stage_id then return new; end if;

  select kind into v_old_kind from dso_pipeline_stages where id = old.stage_id;
  select kind into v_new_kind from dso_pipeline_stages where id = new.stage_id;
  select dso_id into v_dso_id from jobs where id = new.job_id;

  -- No longer rejected: cancels a rejection email that hasn't gone out.
  if v_old_kind = 'rejected' and v_new_kind is distinct from 'rejected' then
    delete from candidate_notices where application_id = new.id and kind = 'rejection';
  end if;

  v_office := v_uid is not null
    and not exists (select 1 from candidates c where c.id = new.candidate_id and c.auth_user_id = v_uid)
    and exists (select 1 from dso_users u where u.dso_id = v_dso_id and u.auth_user_id = v_uid);

  -- The candidate withdrew, answered an offer, or a job did it: they already
  -- know, and anything still waiting is out of date.
  if not v_office then
    delete from stage_settle_queue where application_id = new.id;
    return new;
  end if;

  insert into stage_settle_queue as q (application_id, dso_id, from_stage_id, to_stage_id, due_at)
  values (new.id, v_dso_id, old.stage_id, new.stage_id, now() + interval '10 minutes')
  on conflict (application_id) do update set
    -- Mid-send, the earlier move has already gone out: start from here.
    from_stage_id = case when q.claim is null then q.from_stage_id else old.stage_id end,
    to_stage_id   = excluded.to_stage_id,
    due_at        = excluded.due_at,
    claim         = null,
    claimed_at    = null,
    attempts      = 0;
  -- Back where it started: nothing happened.
  delete from stage_settle_queue where application_id = new.id and from_stage_id = to_stage_id;
  return new;
exception when others then
  -- Telling the candidate must never stop the office from moving a card.
  raise warning 'track_candidate_updates failed: %', sqlerrm;
  return new;
end;
$$;
revoke all on function public.track_candidate_updates() from public, anon, authenticated;

create trigger applications_track_candidate_updates
  after update of stage_id on public.applications
  for each row execute function public.track_candidate_updates();

-- ── 3. The status a candidate may see ──────────────────────────────────────
create or replace function public.candidate_visible_kinds(p_ids uuid[])
returns table (application_id uuid, kind text, since timestamptz)
language sql
stable
security definer
set search_path to 'public'
as $$
  select a.id,
    case
      when s.kind = 'withdrawn' and (a.withdrawn_at is not null or o.response = 'declined') then 'withdrawn'
      when s.kind = 'rejected' and rej.told_at is not null then 'rejected'
      when s.kind = 'hired' and (o.response = 'accepted'
           or a.stage_entered_at <= now() - interval '10 minutes') then 'hired'
      when o.sent_at is not null and o.response is distinct from 'declined' then 'offer'
      when i.created_at is not null then 'interview'
      when rev.told_at is not null then 'screen'
      else 'open'
    end,
    case
      when s.kind = 'withdrawn' and (a.withdrawn_at is not null or o.response = 'declined')
        then coalesce(a.withdrawn_at, o.responded_at)
      when s.kind = 'rejected' and rej.told_at is not null then rej.told_at
      when s.kind = 'hired' and (o.response = 'accepted'
           or a.stage_entered_at <= now() - interval '10 minutes') then a.stage_entered_at
      when o.sent_at is not null and o.response is distinct from 'declined' then o.sent_at
      when i.created_at is not null then i.created_at
      when rev.told_at is not null then rev.told_at
      else a.created_at
    end
  from applications a
  join dso_pipeline_stages s on s.id = a.stage_id
  left join candidate_notices rev on rev.application_id = a.id and rev.kind = 'reviewed'
  left join candidate_notices rej on rej.application_id = a.id and rej.kind = 'rejection'
  -- The latest letter that really went out (not one awaiting approval).
  left join lateral (
    select os.sent_at, r.response, r.responded_at
    from application_offer_sends os
    left join lateral (
      select x.response, x.responded_at from application_offer_responses x
      where x.offer_send_id = os.id order by x.responded_at desc limit 1) r on true
    where os.application_id = a.id and os.approval_status in ('not_required', 'approved')
    order by os.sent_at desc limit 1) o on true
  left join lateral (
    select p.created_at from interview_proposals p
    where p.application_id = a.id and p.status <> 'cancelled'
    order by p.created_at desc limit 1) i on true
  where a.id = any (p_ids);
$$;
revoke all on function public.candidate_visible_kinds(uuid[]) from public, anon, authenticated;
grant execute on function public.candidate_visible_kinds(uuid[]) to service_role;

-- ── Claims: two sweeps at once never send the same thing twice ─────────────
create or replace function public.claim_settled_moves(p_limit integer default 25)
returns setof public.stage_settle_queue
language sql
security definer
set search_path to 'public'
as $$
  update stage_settle_queue q
  set claim = gen_random_uuid(), claimed_at = now(), attempts = q.attempts + 1
  where q.application_id in (
    select application_id from stage_settle_queue
    where due_at <= now() and attempts < 5
      and (claimed_at is null or claimed_at < now() - interval '10 minutes')
    order by due_at limit p_limit for update skip locked)
  returning q.*;
$$;
revoke all on function public.claim_settled_moves(integer) from public, anon, authenticated;
grant execute on function public.claim_settled_moves(integer) to service_role;

create or replace function public.claim_due_rejections(p_limit integer default 25)
returns setof public.candidate_notices
language sql
security definer
set search_path to 'public'
as $$
  update candidate_notices n
  set claim = gen_random_uuid(), claimed_at = now(), attempts = n.attempts + 1
  where n.id in (
    select id from candidate_notices
    where kind = 'rejection' and choice = 'email' and told_at is null
      and send_at <= now() and attempts < 5
      and (claimed_at is null or claimed_at < now() - interval '10 minutes')
    order by send_at limit p_limit for update skip locked)
  returning n.*;
$$;
revoke all on function public.claim_due_rejections(integer) from public, anon, authenticated;
grant execute on function public.claim_due_rejections(integer) to service_role;

-- ── The default rule now says what it does ─────────────────────────────────
update public.automation_rules
set name = 'Tell candidates when their application is being reviewed'
where is_system and trigger_kind = 'application.stage_changed'
  and name = 'Notify candidate on stage change';

create or replace function public.seed_dso_default_automation_rules(p_dso_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rule_id uuid;
begin
  if exists (
    select 1 from public.automation_rules
    where dso_id = p_dso_id and trigger_kind = 'application.stage_changed' and is_system = true
  ) then
    return;
  end if;
  insert into public.automation_rules
    (dso_id, name, trigger_kind, conditions, is_enabled, is_system, sort_order)
  values
    (p_dso_id, 'Tell candidates when their application is being reviewed',
     'application.stage_changed', '[]'::jsonb, true, true, 0)
  returning id into v_rule_id;
  insert into public.automation_rule_actions (rule_id, action_kind, config, sort_order)
  values
    (v_rule_id, 'inbox_system_message', '{}'::jsonb, 0),
    (v_rule_id, 'email_candidate', jsonb_build_object('template_kind', 'candidate.stage_changed'), 1);
end;
$$;

-- ── 6. Stage history is for the office only ────────────────────────────────
drop policy if exists "Status events: candidate read own" on public.application_status_events;

-- ── 5. Health check: same as 20261222120000, plus the two new steps ────────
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
    -- A settled move that was never dealt with
    select 'candidate_update', x.id::text, x.*
    from stage_settle_queue q
    join recent x on x.id = q.application_id
    where q.due_at between now() - interval '3 days' and now() - interval '20 minutes'
    union all
    -- A rejection email the office asked for that never went out
    select 'rejection_email', n.id::text, x.*
    from candidate_notices n
    join recent x on x.id = n.application_id
    where n.kind = 'rejection' and n.choice = 'email' and n.told_at is null
      and n.send_at between now() - interval '3 days' and now() - interval '20 minutes'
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

-- ── 4. The minute timer ────────────────────────────────────────────────────
-- The database checks once a minute and calls the site only when something is
-- due. It proves itself with a key it made up here, so no secret is copied
-- between systems or written in this file.
create extension if not exists pg_net;

create table public.candidate_update_timer (
  id        boolean primary key default true check (id),
  url       text not null,
  wake_key  text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
alter table public.candidate_update_timer enable row level security;
revoke all on public.candidate_update_timer from anon, authenticated;
grant select on public.candidate_update_timer to service_role;
insert into public.candidate_update_timer (url)
values ('https://dsohire.com/api/cron/candidate-updates');

create or replace function public.wake_candidate_updates()
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if exists (
    select 1 from stage_settle_queue
    where due_at <= now() and attempts < 5
      and (claimed_at is null or claimed_at < now() - interval '10 minutes'))
  or exists (
    select 1 from candidate_notices
    where kind = 'rejection' and choice = 'email' and told_at is null
      and send_at <= now() and attempts < 5
      and (claimed_at is null or claimed_at < now() - interval '10 minutes'))
  then
    perform net.http_post(
      url := t.url,
      body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'Authorization', 'Bearer ' || t.wake_key),
      timeout_milliseconds := 60000)
    from candidate_update_timer t;
  end if;
end;
$$;
revoke all on function public.wake_candidate_updates() from public, anon, authenticated;

select cron.schedule('candidate-updates', '* * * * *', 'select public.wake_candidate_updates()');

-- Founder alerts outbox (2026-12-07).
--
-- The first paid DSO (Dec 4) went unnoticed until the Monday pulse because
-- nothing fired in real time. Triggers on the source tables write one row
-- per business moment here, so every code path is covered (sign-up form,
-- Stripe webhook, any of the job publish paths, the scheduled-publish cron).
-- src/lib/founder-alerts/flush.ts claims pending rows and sends them as an
-- email + optional phone push. dedupe_key makes repeat trigger fires (Stripe
-- redeliveries, re-publishing a job) a no-op.
--
-- Service-role only: RLS on, no policies.

create table if not exists public.founder_alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  dedupe_key text not null unique,
  dso_id uuid,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  attempts int not null default 0,
  last_error text
);

create index if not exists founder_alerts_pending_idx
  on public.founder_alerts (created_at) where sent_at is null;

alter table public.founder_alerts enable row level security;

-- ── Enqueue helper ─────────────────────────────────────────────────────────
create or replace function public.enqueue_founder_alert(
  p_kind text, p_dedupe_key text, p_dso_id uuid, p_payload jsonb
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_demo boolean;
begin
  if p_dso_id is not null then
    select coalesce(is_demo, false) or seed_batch is not null
      into v_demo from dsos where id = p_dso_id;
    if coalesce(v_demo, false) then return; end if;
  end if;
  insert into founder_alerts (kind, dedupe_key, dso_id, payload)
  values (p_kind, p_dedupe_key, p_dso_id, coalesce(p_payload, '{}'::jsonb))
  on conflict (dedupe_key) do nothing;
exception when others then
  -- An alert must never break the write that caused it.
  raise warning 'enqueue_founder_alert failed: %', sqlerrm;
end $$;

-- ── New DSO sign-up ────────────────────────────────────────────────────────
create or replace function public.trg_founder_alert_dso() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.is_demo, false) or new.seed_batch is not null then
    return new;
  end if;
  perform enqueue_founder_alert('dso_signup', 'dso_signup:' || new.id, new.id,
    jsonb_build_object('dso_name', new.name, 'city', new.headquarters_city,
      'state', new.headquarters_state, 'practice_count', new.practice_count,
      'channel', new.acquisition_channel, 'source', new.acquisition_source));
  return new;
end $$;

drop trigger if exists founder_alert_dso on public.dsos;
create trigger founder_alert_dso after insert on public.dsos
  for each row execute function public.trg_founder_alert_dso();

-- ── Subscription moments: new paid, upgrade/downgrade, cancel, past due ────
create or replace function public.trg_founder_alert_subscription() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_was_paying boolean;
  v_is_paying boolean;
begin
  select name into v_name from dsos where id = new.dso_id;
  v_is_paying := new.status in ('active', 'trialing');
  v_was_paying := tg_op = 'UPDATE' and old.status in ('active', 'trialing');

  if v_is_paying and not v_was_paying then
    perform enqueue_founder_alert('subscription_started',
      'subscription_started:' || coalesce(new.stripe_subscription_id, new.id::text),
      new.dso_id, jsonb_build_object('dso_name', v_name, 'tier', new.tier,
        'status', new.status, 'price_id', new.stripe_price_id));
  elsif tg_op = 'UPDATE' and v_is_paying and v_was_paying and new.tier is distinct from old.tier then
    perform enqueue_founder_alert('subscription_tier_changed',
      'tier:' || new.id || ':' || old.tier || '>' || new.tier || ':' || to_char(now(), 'YYYYMMDDHH24'),
      new.dso_id, jsonb_build_object('dso_name', v_name, 'from_tier', old.tier, 'tier', new.tier));
  end if;

  if tg_op = 'UPDATE' and new.cancel_at_period_end and not coalesce(old.cancel_at_period_end, false) then
    perform enqueue_founder_alert('subscription_cancel_scheduled',
      'cancel_scheduled:' || new.id || ':' || coalesce(new.current_period_end::text, ''),
      new.dso_id, jsonb_build_object('dso_name', v_name, 'tier', new.tier,
        'period_end', new.current_period_end));
  end if;

  if tg_op = 'UPDATE' and new.status = 'canceled' and old.status is distinct from 'canceled' then
    perform enqueue_founder_alert('subscription_canceled',
      'canceled:' || new.id, new.dso_id,
      jsonb_build_object('dso_name', v_name, 'tier', new.tier));
  end if;

  if new.status in ('past_due', 'unpaid')
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    perform enqueue_founder_alert('payment_failed',
      'payment_failed:' || new.id || ':' || coalesce(new.current_period_start::text, ''),
      new.dso_id, jsonb_build_object('dso_name', v_name, 'tier', new.tier, 'status', new.status));
  end if;

  return new;
end $$;

drop trigger if exists founder_alert_subscription on public.subscriptions;
create trigger founder_alert_subscription after insert or update on public.subscriptions
  for each row execute function public.trg_founder_alert_subscription();

-- ── Job goes live ──────────────────────────────────────────────────────────
create or replace function public.trg_founder_alert_job() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
begin
  if new.status <> 'active' or new.deleted_at is not null then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'active' then return new; end if;
  select name into v_name from dsos where id = new.dso_id;
  perform enqueue_founder_alert('job_posted', 'job_posted:' || new.id, new.dso_id,
    jsonb_build_object('dso_name', v_name, 'job_id', new.id, 'title', new.title,
      'confidential', new.confidential));
  return new;
end $$;

drop trigger if exists founder_alert_job on public.jobs;
create trigger founder_alert_job after insert or update of status on public.jobs
  for each row execute function public.trg_founder_alert_job();

-- ── New application (no candidate details in the alert) ────────────────────
create or replace function public.trg_founder_alert_application() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_job record;
begin
  select j.id, j.title, j.dso_id, d.name as dso_name
    into v_job from jobs j join dsos d on d.id = j.dso_id where j.id = new.job_id;
  if v_job.id is null then return new; end if;
  perform enqueue_founder_alert('application', 'application:' || new.id, v_job.dso_id,
    jsonb_build_object('dso_name', v_job.dso_name, 'job_id', v_job.id,
      'title', v_job.title, 'application_id', new.id, 'source', new.source));
  return new;
end $$;

drop trigger if exists founder_alert_application on public.applications;
create trigger founder_alert_application after insert on public.applications
  for each row execute function public.trg_founder_alert_application();

-- ── Atomic claim for the sender (skip locked, retry stale claims) ──────────
create or replace function public.claim_founder_alerts(p_limit int default 25)
returns setof public.founder_alerts
language sql security definer set search_path = public as $$
  update founder_alerts a
     set claimed_at = now(), attempts = a.attempts + 1
   where a.id in (
     select id from founder_alerts
      where sent_at is null
        and attempts < 5
        and (claimed_at is null or claimed_at < now() - interval '10 minutes')
      order by created_at
      limit p_limit
      for update skip locked)
  returning a.*;
$$;

revoke all on function public.claim_founder_alerts(int) from public, anon, authenticated;
revoke all on function public.enqueue_founder_alert(text, text, uuid, jsonb) from public, anon, authenticated;

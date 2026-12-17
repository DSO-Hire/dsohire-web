-- Applied as founder_admin_people, founder_admin_ops and founder_admin_discoverable.
-- Founder admin: real numbers only, and one place that decides what "real" means.
--
-- 1. analytics.real_dsos / real_candidates: leave out test offices, seeded rows
--    and our own accounts. Every admin count reads through these.
-- 2. analytics.people: visitor-days that look like a person in the US or
--    Canada. Bots, local test runs and our own browsing are left out.
--    Nothing is deleted; raw events stay in analytics.events.
-- 3. admin_ops_*: the lists behind /admin. Service role only. They never
--    return message text, resumes, screening answers or EEO data.
-- 4. Account deletion: AI usage rows no longer block deleting a login.

-- ── 1. What counts as real ────────────────────────────────────────────────
create or replace view analytics.internal_users as
  select u.id from auth.users u
  where u.id in (select auth_user_id from public.admin_users)
     or lower(u.email) ~ '@(dsohire\.com|eslingerdental\.com)$'
     or lower(u.email) ~ '^delivered\+.*@resend\.dev$';

create or replace view analytics.real_dsos as
  select d.* from public.dsos d
  where d.is_demo is not true and d.seed_batch is null and d.deleted_at is null;

create or replace view analytics.real_candidates as
  select c.* from public.candidates c
  where c.seed_batch is null and c.deleted_at is null
    and (c.auth_user_id is null or c.auth_user_id not in (select id from analytics.internal_users))
    and coalesce(lower(c.email), '') !~ '@(dsohire\.com|eslingerdental\.com)$'
    and coalesce(lower(c.email), '') !~ '^delivered\+.*@resend\.dev$';

-- "Visible to recruiters" is cv_visibility. candidates.is_searchable is a legacy flag nothing sets.
create or replace view analytics.discoverable_candidates as
  select c.* from analytics.real_candidates c
  where c.cv_visibility in ('open_to_work', 'recruiters_only') and not coalesce(c.is_guest, false);

create or replace view analytics.real_jobs as
  select j.* from public.jobs j
  join analytics.real_dsos d on d.id = j.dso_id
  where j.deleted_at is null;

create or replace view analytics.real_applications as
  select a.* from public.applications a
  join analytics.real_jobs j on j.id = a.job_id
  join analytics.real_candidates c on c.id = a.candidate_id;

-- ── 2. People, not bots ───────────────────────────────────────────────────
-- visitor_id changes every day, so one row here is one visitor on one day.
-- Event types: 1 pageview, 2 goal, 3 first real interaction (scroll, tap, key).
create or replace view analytics.people as
  select e.visitor_id,
         min(e.occurred_at) as first_at,
         (array_agg(e.channel order by e.occurred_at)
            filter (where e.event_type = 1 and e.referrer_host is not null
                      and e.referrer_host !~ '(dsohire\.com|localhost|stripe\.com)'))[1] as channel
  from analytics.events e
  group by e.visitor_id
  having bool_and(e.country is null or e.country in ('US', 'CA')) and bool_or(e.country in ('US', 'CA'))
     and not bool_or(coalesce(e.referrer_host, '') like 'localhost%')
     and not bool_or(coalesce(e.path, '') ~ '^/(admin|crm)(/|$)')
     and not bool_or(coalesce(e.path, '') like '%source=form-test%')
     and not bool_and(coalesce(e.os, '') = 'Linux')
     and (count(*) filter (where e.event_type = 1) >= 2
          or bool_or(e.event_type in (2, 3))
          or bool_or(e.referrer_host is not null
                     and e.referrer_host !~ '(dsohire\.com|localhost|stripe\.com)'));

create or replace view analytics.people_events as
  select e.* from analytics.events e
  where e.visitor_id in (select visitor_id from analytics.people)
     -- Stripe confirms payment server to server, so it has no visitor country.
     or (e.event_type = 2 and e.event_name = 'checkout_success');

create or replace function public.vantage_overview()
returns jsonb language sql stable security definer
set search_path to 'analytics', 'pg_catalog' as $$
  with ev as materialized (
    select visitor_id, occurred_at from analytics.people_events where event_type = 1
      and occurred_at >= now() - interval '31 days'
  ), today as (select (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago') as t)
  select jsonb_build_object(
    'today', (select jsonb_build_object('visitors', count(distinct visitor_id), 'pageviews', count(*)) from ev, today where occurred_at >= t),
    'last7', (select jsonb_build_object('visitors', count(distinct visitor_id), 'pageviews', count(*)) from ev where occurred_at >= now() - interval '7 days'),
    'last30', (select jsonb_build_object('visitors', count(distinct visitor_id), 'pageviews', count(*)) from ev where occurred_at >= now() - interval '30 days'),
    'live5min', (select count(distinct visitor_id) from analytics.events
                 where occurred_at >= now() - interval '5 minutes' and country in ('US', 'CA') and coalesce(os, '') <> 'Linux'
                   and coalesce(path, '') !~ '^/(admin|crm)(/|$)'),
    'filtered30', (select count(distinct visitor_id) from analytics.events
                   where event_type = 1 and occurred_at >= now() - interval '30 days')
                  - (select count(distinct visitor_id) from ev where occurred_at >= now() - interval '30 days')
  );
$$;

create or replace function public.vantage_channels(p_days integer)
returns table(channel text, visitors bigint, pageviews bigint) language sql stable security definer
set search_path to 'analytics', 'pg_catalog' as $$
  select coalesce(p.channel, 'Direct'), count(distinct e.visitor_id), count(*)
  from analytics.events e join analytics.people p using (visitor_id)
  where e.event_type = 1 and e.occurred_at >= now() - make_interval(days => greatest(p_days, 1))
  group by 1 order by 2 desc, 3 desc;
$$;

create or replace function public.vantage_top_pages(p_days integer, p_limit integer)
returns table(path text, pageviews bigint, visitors bigint) language sql stable security definer
set search_path to 'analytics', 'pg_catalog' as $$
  select coalesce(split_part(path, '?', 1), '(unknown)'), count(*), count(distinct visitor_id)
  from analytics.people_events
  where event_type = 1 and occurred_at >= now() - make_interval(days => greatest(p_days, 1))
  group by 1 order by 3 desc, 2 desc limit greatest(p_limit, 1);
$$;

create or replace function public.vantage_goals(p_days integer)
returns table(event_name text, visitors bigint, events bigint) language sql stable security definer
set search_path to 'analytics', 'pg_catalog' as $$
  select event_name, count(distinct visitor_id), count(*)
  from analytics.people_events
  where event_type = 2 and occurred_at >= now() - make_interval(days => greatest(p_days, 1))
  group by 1 order by 3 desc;
$$;

create or replace function public.vantage_daily_pageviews(p_days integer)
returns table(day date, pageviews bigint) language sql stable security definer
set search_path to 'analytics', 'pg_catalog' as $$
  with ev as materialized (
    select (occurred_at at time zone 'America/Chicago')::date as d from analytics.people_events
    where event_type = 1 and occurred_at >= now() - make_interval(days => greatest(p_days, 1) + 1))
  select g::date, (select count(*) from ev where ev.d = g::date)
  from generate_series((now() at time zone 'America/Chicago')::date - (greatest(p_days, 1) - 1),
                       (now() at time zone 'America/Chicago')::date, interval '1 day') g
  order by 1;
$$;

create or replace function public.vantage_weekly_compare()
returns jsonb language sql stable security definer
set search_path to 'analytics', 'pg_catalog' as $$
  with ev as materialized (select * from analytics.people_events where occurred_at >= now() - interval '14 days'),
  w as (select *, occurred_at >= now() - interval '7 days' as tw from ev),
  s as (select tw, jsonb_build_object(
      'visitors', count(distinct visitor_id) filter (where event_type = 1),
      'pageviews', count(*) filter (where event_type = 1),
      'employer_signups', count(*) filter (where event_name = 'signup_employer'),
      'candidate_signups', count(*) filter (where event_name = 'signup_candidate'),
      'paid', count(*) filter (where event_name = 'checkout_success')) j from w group by tw)
  select jsonb_build_object('this_week', coalesce((select j from s where tw), '{}'::jsonb),
                            'prev_week', coalesce((select j from s where not tw), '{}'::jsonb));
$$;

create or replace function public.vantage_acquisition_loop()
returns table(channel text, employer_signups bigint, employer_paying bigint, candidate_signups bigint)
language sql stable security definer set search_path to 'public', 'pg_catalog' as $$
  with emp as (
    select coalesce(d.acquisition_channel, '(unknown)') as channel, count(*) as signups,
           count(*) filter (where s.status in ('active', 'trialing') and s.stripe_subscription_id is not null) as paying
    from analytics.real_dsos d left join public.subscriptions s on s.dso_id = d.id group by 1),
  cand as (select coalesce(acquisition_channel, '(unknown)') as channel, count(*) as signups
           from analytics.real_candidates group by 1)
  select coalesce(emp.channel, cand.channel), coalesce(emp.signups, 0), coalesce(emp.paying, 0), coalesce(cand.signups, 0)
  from emp full outer join cand on emp.channel = cand.channel order by 2 desc, 4 desc;
$$;

-- Supply and demand page: same rule.
create or replace function public.admin_liquidity_buyer_leak()
returns bigint language sql stable security definer set search_path to 'public', 'pg_catalog' as $$
  select count(*) from analytics.discoverable_candidates c
  where not exists (select 1 from applications a where a.candidate_id = c.id);
$$;

create or replace function public.admin_liquidity_matrix()
returns table(role_category text, metro text, demand bigint, supply bigint)
language sql stable security definer set search_path to 'public', 'pg_catalog' as $$
  with demand as (
    select j.role_category::text as role_category, (dl.city || ', ' || dl.state) as metro, count(distinct j.id) as demand
    from analytics.real_jobs j join job_locations jl on jl.job_id = j.id join dso_locations dl on dl.id = jl.location_id
    where j.status = 'active' and dl.city is not null and dl.state is not null group by 1, 2),
  supply as (
    select r.role as role_category, (c.current_location_city || ', ' || c.current_location_state) as metro, count(distinct c.id) as supply
    from analytics.discoverable_candidates c cross join lateral unnest(c.desired_roles) as r(role)
    where c.current_location_city is not null and c.current_location_state is not null group by 1, 2)
  select coalesce(d.role_category, s.role_category), coalesce(d.metro, s.metro), coalesce(d.demand, 0), coalesce(s.supply, 0)
  from demand d full outer join supply s on d.role_category = s.role_category and d.metro = s.metro
  order by (coalesce(d.demand, 0) + coalesce(s.supply, 0)) desc;
$$;

create or replace function public.admin_liquidity_seller_leaks(p_limit integer)
returns table(job_id uuid, title text, dso_name text, metro text, posted_at timestamptz, days_live numeric)
language sql stable security definer set search_path to 'public', 'pg_catalog' as $$
  select j.id, j.title, d.name, coalesce(loc.city || ', ' || loc.state, 'No location'), j.posted_at,
         round(extract(epoch from (now() - j.posted_at)) / 86400, 0)
  from analytics.real_jobs j join dsos d on d.id = j.dso_id
  left join lateral (select dl.city, dl.state from job_locations jl join dso_locations dl on dl.id = jl.location_id
                     where jl.job_id = j.id limit 1) loc on true
  where j.status = 'active' and not exists (select 1 from applications a where a.job_id = j.id)
  order by j.posted_at asc nulls last limit greatest(p_limit, 1);
$$;

create or replace function public.admin_liquidity_velocity()
returns table(role_category text, jobs_with_apps bigint, median_days numeric)
language sql stable security definer set search_path to 'public', 'pg_catalog' as $$
  with firsts as (
    select j.id, j.role_category::text as role_category, j.posted_at, min(a.created_at) as first_app
    from analytics.real_jobs j join analytics.real_applications a on a.job_id = j.id
    where j.posted_at is not null group by 1, 2, 3)
  select role_category, count(*),
         round(percentile_cont(0.5) within group (order by extract(epoch from (first_app - posted_at)) / 86400)::numeric, 1)
  from firsts group by 1 order by 3 desc nulls last;
$$;

-- ── 3. The lists behind /admin ────────────────────────────────────────────
create or replace function public.admin_ops_customers()
returns jsonb language sql stable security definer set search_path to 'public', 'pg_catalog' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.paying desc, x.created_at desc), '[]'::jsonb) from (
    select d.id, d.name, d.slug, d.status::text, d.created_at, d.headquarters_city as city, d.headquarters_state as state,
      s.tier::text, s.status::text as sub_status, s.current_period_end, coalesce(s.cancel_at_period_end, false) as cancelling,
      (s.status = 'active' and s.stripe_subscription_id is not null) is true as paying,
      (select count(*) from jobs j where j.dso_id = d.id and j.deleted_at is null and j.status = 'active') as live_jobs,
      (select count(*) from jobs j where j.dso_id = d.id and j.deleted_at is null) as total_jobs,
      (select count(*) from analytics.real_applications a join jobs j on j.id = a.job_id where j.dso_id = d.id) as applications,
      (select count(*) from dso_locations l where l.dso_id = d.id) as locations,
      (select count(*) from dso_users u where u.dso_id = d.id) as team,
      (select u.full_name from dso_users u where u.dso_id = d.id and u.role = 'owner' order by u.created_at limit 1) as owner_name,
      (select au.email from dso_users u join auth.users au on au.id = u.auth_user_id
        where u.dso_id = d.id and u.role = 'owner' order by u.created_at limit 1) as owner_email,
      (select max(greatest(au.last_sign_in_at,
                (select max(greatest(se.created_at, se.updated_at, se.refreshed_at at time zone 'utc')) from auth.sessions se where se.user_id = au.id)))
        from dso_users u join auth.users au on au.id = u.auth_user_id where u.dso_id = d.id) as last_seen_at,
      (select coalesce(jsonb_agg(jsonb_build_object('email', i.email, 'role', i.role, 'sent_at', i.created_at,
                'expired', i.expires_at < now(),
                -- Signed up on their own instead of accepting: they're sitting in a different account.
                'other_account', (select o.name from dso_users ou join auth.users oa on oa.id = ou.auth_user_id
                                  join dsos o on o.id = ou.dso_id where lower(oa.email) = lower(i.email) and o.id <> d.id limit 1))
                order by i.created_at), '[]'::jsonb)
        from dso_invitations i where i.dso_id = d.id and i.accepted_at is null and i.revoked_at is null) as invites,
      -- A second, unpaid account with the same name as an older one.
      (select o.id from analytics.real_dsos o where lower(o.name) = lower(d.name) and o.id <> d.id and o.created_at < d.created_at
        order by o.created_at limit 1) as duplicate_of
    from analytics.real_dsos d left join subscriptions s on s.dso_id = d.id
  ) x;
$$;

create or replace function public.admin_ops_jobs(p_job_id uuid default null)
returns jsonb language sql stable security definer set search_path to 'public', 'pg_catalog' as $$
  with ppl as materialized (select visitor_id from analytics.people)
  select coalesce(jsonb_agg(to_jsonb(x) order by (x.status = 'active') desc, x.posted_at desc nulls last), '[]'::jsonb) from (
    select j.id, j.title, j.status::text, j.visibility::text, coalesce(j.confidential, false) as confidential, j.distribution_enabled,
      j.role_category::text as role, j.dso_id, d.name as dso_name, j.posted_at, j.created_at,
      loc.city, loc.state, coalesce(loc.n, 0) as locations,
      (j.compensation_visible and (j.compensation_min is not null or j.est_annual_min is not null)) is true as pay_shown,
      coalesce(v.views, 0) as views, coalesce(v.views7, 0) as views7, coalesce(v.spark, '[]'::jsonb) as spark,
      coalesce(v.sources, '[]'::jsonb) as sources,
      (select count(distinct coalesce(st.session_id, st.id::text)) from application_starts st where st.job_id = j.id
         and (st.session_id is null or st.session_id !~ '^-?[0-9]+$' or st.session_id::bigint in (select visitor_id from ppl))) as starts,
      (select count(*) from analytics.real_applications a where a.job_id = j.id) as applications,
      (select count(*) from analytics.real_applications a where a.job_id = j.id and a.first_response_at is null
         and a.withdrawn_at is null
         and not exists (select 1 from application_messages m where m.application_id = a.id and m.sender_role = 'employer' and m.kind = 'text')) as waiting,
      (select max(a.created_at) from analytics.real_applications a where a.job_id = j.id) as last_application_at
    from analytics.real_jobs j join dsos d on d.id = j.dso_id
    left join lateral (select min(dl.city) as city, min(dl.state) as state, count(*) as n
      from job_locations jl join dso_locations dl on dl.id = jl.location_id where jl.job_id = j.id) loc on true
    left join lateral (
      with ve as (select distinct on (coalesce(e.session_id, e.id::text)) e.viewed_at, e.source, e.referer_host
                  from job_view_events e where e.job_id = j.id and not e.is_authenticated
                    and coalesce(e.referer_host, '') not like 'localhost%'
                    and (e.session_id is null or e.session_id !~ '^-?[0-9]+$'
                         or e.session_id::bigint in (select visitor_id from ppl))
                  order by coalesce(e.session_id, e.id::text), e.viewed_at)
      select count(*) as views, count(*) filter (where viewed_at > now() - interval '7 days') as views7,
        (select jsonb_agg((select count(*) from ve where (ve.viewed_at at time zone 'America/Chicago')::date = g::date) order by g)
           from generate_series((now() at time zone 'America/Chicago')::date - 13, (now() at time zone 'America/Chicago')::date, interval '1 day') g) as spark,
        (select jsonb_agg(jsonb_build_object('source', s.src, 'n', s.n) order by s.n desc) from (
           select coalesce(case when ve.source like 'careers-embed%' then 'Their website' else ve.source end,
                           case when ve.referer_host is null then 'Direct'
                                when ve.referer_host ~ 'linkedin' then 'LinkedIn' when ve.referer_host ~ 'google' then 'Google'
                                when ve.referer_host ~ 'indeed' then 'Indeed' when ve.referer_host ~ 'facebook' then 'Facebook'
                                when ve.referer_host ~ 'dsohire\.com' then 'Our site' else ve.referer_host end) as src,
                  count(*) as n from ve group by 1 order by 2 desc limit 6) s) as sources
      from ve) v on true
    where p_job_id is null or j.id = p_job_id
  ) x;
$$;

-- First name and last initial only. Never message text, resumes or answers.
create or replace function public.admin_ops_applications(p_job_id uuid default null, p_limit integer default 200)
returns jsonb language sql stable security definer set search_path to 'public', 'pg_catalog' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) from (
    select a.id, a.created_at, a.job_id, j.title as job_title, j.dso_id, d.name as dso_name, a.candidate_id,
      trim(coalesce(c.first_name, 'Applicant') || coalesce(' ' || left(c.last_name, 1) || '.', '')) as applicant,
      coalesce(c.is_guest, false) as guest, (c.auth_user_id is not null) as signed_in, a.source,
      (select jsonb_build_object('city', dl.city, 'state', dl.state) from job_locations jl join dso_locations dl on dl.id = jl.location_id where jl.job_id = a.job_id limit 1) as place,
      st.label as stage, st.kind as stage_kind, a.stage_entered_at, a.withdrawn_at, a.hired_at, (a.resume_url is not null) as has_resume,
      least(a.first_response_at, m.first_office) as answered_at,
      m.last_office_at, m.last_office_read, m.last_office_emailed, m.last_applicant_at, m.last_applicant_read,
      (select min(o.start_at) from interview_bookings b join interview_proposals p on p.id = b.proposal_id
         join interview_proposal_options o on o.id = b.selected_option_id where p.application_id = a.id and o.start_at > now()) as interview_at
    from analytics.real_applications a join jobs j on j.id = a.job_id join dsos d on d.id = j.dso_id
    join candidates c on c.id = a.candidate_id left join dso_pipeline_stages st on st.id = a.stage_id
    left join lateral (select
        min(q.created_at) filter (where q.sender_role = 'employer') as first_office,
        max(q.created_at) filter (where q.sender_role = 'employer') as last_office_at,
        (array_agg(q.read_at is not null order by q.created_at desc) filter (where q.sender_role = 'employer'))[1] as last_office_read,
        (array_agg(q.notified_at is not null order by q.created_at desc) filter (where q.sender_role = 'employer'))[1] as last_office_emailed,
        max(q.created_at) filter (where q.sender_role = 'candidate') as last_applicant_at,
        (array_agg(q.read_at is not null order by q.created_at desc) filter (where q.sender_role = 'candidate'))[1] as last_applicant_read
      from application_messages q where q.application_id = a.id and q.kind = 'text' and q.deleted_at is null) m on true
    where p_job_id is null or a.job_id = p_job_id
    order by a.created_at desc limit least(greatest(p_limit, 1), 500)
  ) x;
$$;

create or replace function public.admin_ops_candidates(p_limit integer default 200)
returns jsonb language sql stable security definer set search_path to 'public', 'pg_catalog' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) from (
    select c.id, c.full_name as name, c.created_at, c.current_title as title, c.current_location_city as city, c.current_location_state as state,
      c.desired_roles, coalesce(c.is_guest, false) as guest, 
      (c.cv_visibility in ('open_to_work', 'recruiters_only') and not coalesce(c.is_guest, false)) as discoverable,
      (c.assessment_completed_at is not null or c.dsofit_assessment_completed_at is not null) as assessed,
      (c.resume_url is not null) as has_resume, c.acquisition_channel as channel,
      (select count(*) from applications a where a.candidate_id = c.id) as applications,
      (select greatest(au.last_sign_in_at, (select max(greatest(se.created_at, se.updated_at, se.refreshed_at at time zone 'utc')) from auth.sessions se where se.user_id = au.id))
         from auth.users au where au.id = c.auth_user_id) as last_seen_at
    from analytics.real_candidates c order by c.created_at desc limit least(greatest(p_limit, 1), 500)
  ) x;
$$;

create or replace function public.admin_ops_pulse()
returns jsonb language sql stable security definer set search_path to 'public', 'pg_catalog' as $$
  with days as (select g::date as d from generate_series((now() at time zone 'America/Chicago')::date - 27, (now() at time zone 'America/Chicago')::date, interval '1 day') g),
  ppl as materialized (select (e.occurred_at at time zone 'America/Chicago')::date as d, count(distinct e.visitor_id) as n
    from analytics.people_events e where e.event_type = 1 and e.occurred_at > now() - interval '29 days' group by 1),
  apps as (select (created_at at time zone 'America/Chicago')::date as d, count(*) as n from analytics.real_applications where created_at > now() - interval '29 days' group by 1),
  cand as (select (created_at at time zone 'America/Chicago')::date as d, count(*) as n from analytics.real_candidates where created_at > now() - interval '29 days' group by 1)
  select jsonb_build_object(
    'days', (select jsonb_agg(jsonb_build_object('d', days.d, 'people', coalesce(ppl.n, 0), 'applications', coalesce(apps.n, 0), 'candidates', coalesce(cand.n, 0)) order by days.d)
             from days left join ppl using (d) left join apps using (d) left join cand using (d)),
    'candidates_total', (select count(*) from analytics.real_candidates),
    'discoverable', (select count(*) from analytics.discoverable_candidates),
    'support_open', (select count(*) from support_requests r where r.status in ('new', 'in_progress')
                       and (r.auth_user_id is null or r.auth_user_id in (select u.id from auth.users u where u.id not in (select id from analytics.internal_users)))),
    'billing_attention', (select count(*) from subscriptions s join analytics.real_dsos d on d.id = s.dso_id where s.status in ('past_due', 'incomplete', 'unpaid'))
  );
$$;

create or replace function public.admin_ops_activity(p_limit integer default 40)
returns jsonb language sql stable security definer set search_path to 'public', 'pg_catalog' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc), '[]'::jsonb) from (
    select * from (
      select d.created_at as at, 'dso' as kind, d.name as title, 'Signed up' as detail, '/admin/dso/' || d.id as href from analytics.real_dsos d
      union all select s.created_at, 'paid', d.name, 'Started the ' || initcap(s.tier::text) || ' plan', '/admin/dso/' || d.id
        from subscriptions s join analytics.real_dsos d on d.id = s.dso_id where s.stripe_subscription_id is not null and s.status = 'active'
      union all select coalesce(j.posted_at, j.created_at), 'job', j.title, d.name || ' posted a job', '/admin/job/' || j.id
        from analytics.real_jobs j join dsos d on d.id = j.dso_id where j.status <> 'draft'
      union all select a.created_at, 'application', j.title, 'New applicant at ' || d.name, '/admin/applications#' || a.id
        from analytics.real_applications a join jobs j on j.id = a.job_id join dsos d on d.id = j.dso_id
      union all select m.created_at, 'message', j.title,
          case when m.sender_role = 'employer' then d.name || ' messaged an applicant' else 'An applicant replied to ' || d.name end, '/admin/applications#' || a.id
        from application_messages m join analytics.real_applications a on a.id = m.application_id join jobs j on j.id = a.job_id join dsos d on d.id = j.dso_id
        where m.kind = 'text' and m.deleted_at is null
      union all select b.candidate_confirmed_at, 'interview', j.title, 'Interview booked with ' || d.name, '/admin/applications#' || a.id
        from interview_bookings b join interview_proposals p on p.id = b.proposal_id join analytics.real_applications a on a.id = p.application_id
        join jobs j on j.id = a.job_id join dsos d on d.id = j.dso_id
      union all select a.hired_at, 'hired', j.title, d.name || ' made a hire', '/admin/applications#' || a.id
        from analytics.real_applications a join jobs j on j.id = a.job_id join dsos d on d.id = j.dso_id where a.hired_at is not null
      union all select c.created_at, 'candidate', coalesce(c.full_name, 'New candidate'), 'Candidate signed up', '/admin/candidate/' || c.id
        from analytics.real_candidates c where not coalesce(c.is_guest, false)
      union all select v.last_seen_at, 'demo', coalesce(v.for_label, 'Someone'), 'Opened the live demo', '/admin/leads' from demo_visits v
        where coalesce(v.for_key, '') <> 'qa-probe'
      union all select l.created_at, 'lead', coalesce(l.company, l.name, 'New message'), 'Sent the contact form', '/admin/leads' from marketing_leads l
        where l.kind in ('contact', 'demo_request', 'calculator') and l.status <> 'spam'
    ) u where u.at is not null order by u.at desc limit least(greatest(p_limit, 1), 200)
  ) x;
$$;

-- When each background job last finished, so a silent stop is visible.
create table if not exists public.ops_heartbeats (
  key text primary key,
  ran_at timestamptz not null default now(),
  note text
);
alter table public.ops_heartbeats enable row level security;
revoke all on public.ops_heartbeats from anon, authenticated;

-- The founder's own targets (shown on Today). One row per goal.
create table if not exists public.founder_goals (
  key text primary key check (key in ('paying_dsos', 'weekly_touches')),
  target integer not null check (target between 1 and 10000),
  due_on date,
  updated_at timestamptz not null default now()
);
alter table public.founder_goals enable row level security;
revoke all on public.founder_goals from anon, authenticated;
insert into public.founder_goals (key, target, due_on) values
  ('paying_dsos', 2, '2026-12-31'), ('weekly_touches', 10, null)
on conflict (key) do nothing;

create or replace function public.admin_ops_health()
returns jsonb language sql stable security definer set search_path to 'public', 'pg_catalog' as $$
  with mail as (select * from email_log e where e.created_at > now() - interval '7 days' and e.to_email not like 'delivered+%@resend.dev')
  select jsonb_build_object(
    'sent', (select count(*) from mail where status in ('sent', 'delivered')),
    'delivered', (select count(*) from mail where status = 'delivered'),
    'problems', (select count(*) from mail where status in ('failed', 'bounced', 'complained')),
    'stuck', (select count(*) from mail where status = 'sent' and created_at < now() - interval '1 hour'),
    'by_kind', (select coalesce(jsonb_agg(to_jsonb(k) order by k.n desc), '[]'::jsonb) from (
        select template, count(*) as n, count(*) filter (where status = 'delivered') as delivered,
               count(*) filter (where status in ('failed', 'bounced', 'complained')) as problems, max(created_at) as last_at
        from mail group by 1) k),
    'recent_problems', (select coalesce(jsonb_agg(to_jsonb(p) order by p.created_at desc), '[]'::jsonb) from (
        select id, template, status, created_at, left(error, 160) as error from email_log
        where status in ('failed', 'bounced', 'complained') and created_at > now() - interval '30 days'
          and to_email not like 'delivered+%@resend.dev' order by created_at desc limit 15) p),
    'broken', (select coalesce(jsonb_agg(to_jsonb(b) order by b.created_at desc), '[]'::jsonb) from (
        select id, created_at, sent_at, payload ->> 'check' as chk, payload ->> 'title' as title, payload ->> 'application_id' as application_id
        from founder_alerts where kind = 'broken' and created_at > now() - interval '14 days' order by created_at desc limit 20) b),
    'alerts_waiting', (select count(*) from founder_alerts where sent_at is null and created_at < now() - interval '15 minutes'),
    'messages_unsent', (select count(*) from application_messages m join analytics.real_applications a on a.id = m.application_id
        where m.kind = 'text' and m.notified_at is null and m.read_at is null and m.deleted_at is null
          and m.created_at between now() - interval '3 days' and now() - interval '10 minutes'),
    'heartbeats', (select coalesce(jsonb_object_agg(key, ran_at), '{}'::jsonb) from ops_heartbeats)
  );
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'admin_ops_customers()', 'admin_ops_jobs(uuid)', 'admin_ops_applications(uuid, integer)', 'admin_ops_candidates(integer)',
    'admin_ops_pulse()', 'admin_ops_activity(integer)', 'admin_ops_health()',
    'vantage_overview()', 'vantage_channels(integer)', 'vantage_top_pages(integer, integer)', 'vantage_goals(integer)',
    'vantage_daily_pageviews(integer)', 'vantage_weekly_compare()', 'vantage_acquisition_loop()',
    'admin_liquidity_buyer_leak()', 'admin_liquidity_matrix()', 'admin_liquidity_seller_leaks(integer)', 'admin_liquidity_velocity()'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
revoke all on analytics.internal_users, analytics.real_dsos, analytics.real_candidates, analytics.discoverable_candidates, analytics.real_jobs,
  analytics.real_applications, analytics.people, analytics.people_events from public, anon, authenticated;

-- ── 4. Deleting an account really deletes the login ───────────────────────
-- AI usage rows are cost records. Keep the cost, drop the link to the person.
alter table public.ai_usage_events alter column user_id drop not null;
alter table public.ai_usage_events drop constraint ai_usage_events_user_id_fkey;
alter table public.ai_usage_events add constraint ai_usage_events_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

-- 277_lead_touches_abandoned_carts.sql
--
-- Online Join abandoned carts as Lead Touches ('abandoned_cart').
--
-- Online Join (prospects repo) writes a row to online_signups at /start; a
-- finished join ends as status 'agreement_created'. An abandoned cart here is:
--   * one touch per person (email), per club, per Pacific day: people retry,
--     and three tries in ten minutes are one visit, not three;
--   * counted once the person has been gone an hour without finishing;
--   * skipped when they DID join online that same day (the misses were retries).
-- form_name says where they stopped (Review / Payment / Payment Failed), from
-- their furthest attempt that day; offer = the plan they picked; UTMs and
-- fbclid carry over. A cart that's later finished on another day stays a touch,
-- and the nightly outcomes refresh (275) marks it Joined.
--
-- Step-4 captures from /api/online-join/lead (name/email/phone only, before
-- /start) have no online_signups row and are not covered.
--
-- Runs every 10 minutes from pg_cron (ghl-sync then mirrors new touches to
-- GHL); the first run below loads December 2026 to match the launch backfill.

alter table public.lead_touches drop constraint if exists lead_touches_source_type_check;
alter table public.lead_touches add constraint lead_touches_source_type_check check (source_type in (
  'walk_in', 'facebook_lead_ad', 'website_form', 'quiz', 'phone_call',
  'referral', 'online_join', 'instagram_dm', 'abandoned_cart', 'other'));

create or replace function public.lead_touches_from_abandoned_carts(
  p_since timestamptz default now() - interval '3 days')
returns integer
language plpgsql
as $$
declare
  n integer;
begin
  with s as (
    select os.*, c.slug,
           lower(btrim(os.email)) as em,
           (os.started_at at time zone 'America/Los_Angeles')::date as day
      from public.online_signups os
      join public.online_join_locations l on l.wcs_location_id = os.wcs_location_id
      join public.clubs c on c.club_number = l.abc_club_number
     where os.started_at >= p_since
       and nullif(btrim(os.email), '') is not null
  ),
  open_days as (
    -- person-club-days with no finished join that day, quiet for an hour
    select slug, em, day
      from s
     group by slug, em, day
    having bool_and(status is distinct from 'agreement_created')
       and max(started_at) < now() - interval '1 hour'
  ),
  pick as (
    -- the furthest attempt that day (failed > payment > review > earlier), latest first
    select distinct on (s.slug, s.em, s.day) s.*
      from s
      join open_days o using (slug, em, day)
     order by s.slug, s.em, s.day,
              case s.status when 'failed' then 3 when 'payment_pending' then 2 when 'reviewing' then 1 else 0 end desc,
              s.started_at desc
  ),
  firsts as (
    select slug, em, day, min(started_at) as first_at from s group by slug, em, day
  )
  insert into public.lead_touches as t (
    source_record_id, source_system, source_type, occurred_at, location_slug,
    ghl_contact_id, contact_name, email, phone,
    form_name, session_source, offer,
    utm_source, utm_medium, utm_campaign, utm_content, utm_term, fbclid, raw
  )
  select
    'oj_abandon:' || p.slug || ':' || p.em || ':' || p.day,
    'online_join', 'abandoned_cart', f.first_at, p.slug,
    nullif(btrim(p.ghl_contact_id), ''),
    nullif(btrim(concat_ws(' ', btrim(p.first_name), btrim(p.last_name))), ''),
    p.em, nullif(btrim(p.cell_phone), ''),
    'Online Join - left at ' || case p.status
      when 'failed' then 'Payment Failed'
      when 'payment_pending' then 'Payment'
      when 'reviewing' then 'Review'
      else initcap(replace(coalesce(p.status, 'start'), '_', ' ')) end,
    case when nullif(p.fbclid, '') is not null or p.utm_source ~* '^(facebook|fb|ig|instagram|meta)' then 'Paid Social'
         when p.utm_medium ~* '^(cpc|ppc|paid)' then 'Paid Search'
         when nullif(p.utm_source, '') is not null then 'Campaign'
         else 'Online Join' end,
    pl.plan_label,
    nullif(p.utm_source, ''), nullif(p.utm_medium, ''), nullif(p.utm_campaign, ''),
    nullif(p.utm_content, ''), nullif(p.utm_term, ''), nullif(p.fbclid, ''),
    jsonb_build_object('online_signup_id', p.id, 'status', p.status)
  from pick p
  join firsts f using (slug, em, day)
  left join public.online_join_plans pl on pl.id = p.plan_id
  on conflict (source_record_id) do nothing;

  get diagnostics n = row_count;
  return n;
end;
$$;

comment on function public.lead_touches_from_abandoned_carts(timestamptz) is
  'Adds abandoned Online Join carts (online_signups) as lead_touches, one per person/club/Pacific day. pg_cron every 10 min.';

revoke execute on function public.lead_touches_from_abandoned_carts(timestamptz) from public, anon, authenticated;

-- December 2026 to match the launch backfill.
select public.lead_touches_from_abandoned_carts(timestamptz '2026-12-01 00:00 America/Los_Angeles');
-- Score the new rows now rather than waiting for the nightly run.
select public.refresh_lead_touch_outcomes('2026-11-30');

select cron.schedule(
  'lead-touches-abandoned-carts',
  '7-59/10 * * * *',
  $$select public.lead_touches_from_abandoned_carts()$$
);

notify pgrst, 'reload schema';

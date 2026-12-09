-- 275_lead_touch_outcomes.sql
--
-- Nightly Lead Touch outcomes: First Touch, Joined, Days to Join.
-- Needs migration 273 (lead_touches) first.
--
-- FIRST TOUCH  the person's earliest touch at ANY club (person = email, else
--              last 10 phone digits). Triggers in 273 keep it right on insert;
--              this re-derives it for every row, so nothing can drift.
--
-- JOINED       the person started a membership at any club on or after the
--              touch day (Pacific) and within 180 days of it. The start is
--              abc_members.since_date (the original join, never moves) or, for
--              someone who comes back after leaving, sign_date (it moves to the
--              new agreement). A member who already belonged before the touch
--              is not "joined" by it. A walk-in the desk marked "Membership
--              Sale" counts as joined that day even before ABC catches up.
--
-- DAYS TO JOIN join day minus touch day.
--
-- Linking to ABC follows day_one_link_conversions (229): email first, then
-- phone where the first names also agree, so a shared household phone can't
-- credit a spouse's join.
--
-- Only rows whose values actually change are updated, and outcome_checked_at
-- is bookkeeping (273 ignores it for updated_at), so the nightly run re-pushes
-- to GHL only the touches whose outcome moved.

create or replace function public.refresh_lead_touch_outcomes(p_since date default (current_date - 200))
returns integer
language plpgsql
as $$
declare
  n_first integer;
  n_join integer;
begin
  -- First touch, every row.
  with f as (
    select id,
           case when person_key is null then null
                else occurred_at = min(occurred_at) over (partition by person_key) end as ft
    from public.lead_touches
  )
  update public.lead_touches t
     set first_touch = f.ft
    from f
   where f.id = t.id
     and t.first_touch is distinct from f.ft;
  get diagnostics n_first = row_count;

  -- Joined / days to join, touches on or after p_since.
  with d as materialized (
    select t.id,
           (t.occurred_at at time zone 'America/Los_Angeles')::date as touch_day,
           nullif(lower(btrim(t.email)), '') as em,
           right(regexp_replace(coalesce(t.phone, ''), '\D', '', 'g'), 10) as ph,
           nullif(lower(split_part(btrim(coalesce(t.contact_name, '')), ' ', 1)), '') as fn,
           (t.source_type = 'walk_in' and t.tour_outcome = 'Membership Sale') as desk_sale
    from public.lead_touches t
    where (t.occurred_at at time zone 'America/Los_Angeles')::date >= p_since
  ),
  mem as materialized (
    select member_id,
           nullif(lower(btrim(email)), '') as em,
           right(regexp_replace(coalesce(mobile_phone, primary_phone, ''), '\D', '', 'g'), 10) as ph,
           nullif(lower(btrim(first_name)), '') as fn,
           since_date, sign_date
    from public.abc_members
    where coalesce(is_non_member, false) = false
      and (since_date is not null or sign_date is not null)
  ),
  starts as materialized (
    select member_id, em, ph, fn, since_date as start_day from mem where since_date is not null
    union
    select member_id, em, ph, fn, sign_date from mem where sign_date is not null
  ),
  cand as (
    select d.id, s.member_id, s.start_day, 1 as pri
      from d join starts s on s.em = d.em
     where d.em is not null
       and s.start_day between d.touch_day and d.touch_day + 180
    union all
    select d.id, s.member_id, s.start_day, 2
      from d join starts s on s.ph = d.ph and length(d.ph) = 10
     where (d.fn is null or s.fn is null or d.fn = s.fn)
       and s.start_day between d.touch_day and d.touch_day + 180
  ),
  best as (
    select distinct on (id) id, member_id, start_day
      from cand
     order by id, start_day, pri, member_id
  ),
  res as (
    select d.id,
           (b.id is not null or d.desk_sale) as converted,
           coalesce(b.start_day, case when d.desk_sale then d.touch_day end) as joined_on,
           coalesce(b.start_day, case when d.desk_sale then d.touch_day end) - d.touch_day as days_to_join,
           b.member_id
      from d left join best b on b.id = d.id
  ),
  upd as (
    update public.lead_touches t
       set converted = res.converted,
           joined_on = res.joined_on,
           days_to_join = res.days_to_join,
           abc_member_id = coalesce(res.member_id, t.abc_member_id)
      from res
     where res.id = t.id
       and (t.converted is distinct from res.converted
            or t.joined_on is distinct from res.joined_on
            or t.days_to_join is distinct from res.days_to_join
            or (res.member_id is not null and t.abc_member_id is distinct from res.member_id))
    returning 1
  )
  select count(*) into n_join from upd;

  update public.lead_touches
     set outcome_checked_at = now()
   where (occurred_at at time zone 'America/Los_Angeles')::date >= p_since;

  return n_first + n_join;
end;
$$;

comment on function public.refresh_lead_touch_outcomes(date) is
  'Re-derives lead_touches.first_touch (all rows) and converted/joined_on/days_to_join/abc_member_id for touches since p_since. Nightly via pg_cron.';

-- Everything so far, once.
select public.refresh_lead_touch_outcomes('2000-01-01');

-- Nightly at 11:20 UTC (3:20 AM Pacific in winter, 4:20 AM in summer), after
-- the ABC member sync has caught up on the day's joins.
select cron.schedule(
  'refresh-lead-touch-outcomes',
  '20 11 * * *',
  $$select public.refresh_lead_touch_outcomes()$$
);

notify pgrst, 'reload schema';

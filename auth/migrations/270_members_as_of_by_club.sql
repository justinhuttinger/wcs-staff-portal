-- 270: members on the books at a date, one row per club.
--
-- For Analytics > L10's Total Members column. analytics_topline_members_as_of
-- answers the same question as one number for a set of clubs; calling it once
-- per club per window (8 clubs x 7 windows) took ~0.9s a call because the
-- conditional-membership exclusion is rebuilt every time. Grouped, every club
-- comes back in one pass (~0.6s).
--
-- THE WHERE CLAUSE IS COPIED FROM THE LIVE analytics_topline_members_as_of
-- (pg_get_functiondef, 2026-12-08), so L10's count per club is exactly the
-- "Members" figure Club Snapshot and Topline show. Change one, change both.

create or replace function public.analytics_members_as_of_by_club(
  p_at       date,
  p_clubs    text[]  default null,
  p_exclude  boolean default true,
  p_category text    default 'all',
  p_basis    text    default 'members'
)
returns table (club_number text, members bigint)
language sql
stable
as $function$
  with skip as (select lower(membership_type) as t from public.abc_membership_skip_list),
  dead as (select * from public.analytics_members_excluded_as_of(p_at))
  select m.club_number::text, count(*)
  from public.abc_members m
  left join public.abc_membership_categories mc on lower(mc.membership_type) = lower(m.membership_type)
  where (p_clubs is null or m.club_number = any(p_clubs))
    and (not p_exclude or lower(coalesce(m.membership_type, '')) not in (select t from skip))
    and (not p_exclude or not exists (select 1 from dead d
         where d.club_number = m.club_number and d.member_id = m.member_id))
    and (p_category = 'all' or coalesce(mc.category, 'Other') = p_category)
    and (p_basis <> 'agreements' or m.is_primary_member is true)
    and m.since_date <= p_at
    and not (m.member_status in ('Cancelled','Expired','Return For Collection')
             and m.member_status_date <= p_at)
  group by m.club_number;
$function$;

grant execute on function public.analytics_members_as_of_by_club(date, text[], boolean, text, text) to service_role;

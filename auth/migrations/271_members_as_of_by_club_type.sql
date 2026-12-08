-- 271: members on the books at a date, one row per club AND membership type.
--
-- 270 (analytics_members_as_of_by_club) gave L10 one count per club. L10 now
-- drops some membership types for one club only (Wilsonville: Apartment
-- Resident, KIDS), which a per-club total cannot do, so the count comes back
-- split by type and the report leaves those rows out. Summed over types it is
-- exactly 270's per-club count; the WHERE clause is the same, copied from the
-- live analytics_topline_members_as_of (Club Snapshot's Members).
--
-- 270 is left in place, unused by L10 after this, so a deploy running the
-- previous code keeps working while this one rolls out.

create or replace function public.analytics_members_as_of_by_club_type(
  p_at       date,
  p_clubs    text[]  default null,
  p_exclude  boolean default true,
  p_category text    default 'all',
  p_basis    text    default 'members'
)
returns table (club_number text, membership_type text, members bigint)
language sql
stable
as $function$
  with skip as (select lower(membership_type) as t from public.abc_membership_skip_list),
  dead as (select * from public.analytics_members_excluded_as_of(p_at))
  select m.club_number::text, m.membership_type::text, count(*)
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
  group by m.club_number, m.membership_type;
$function$;

grant execute on function public.analytics_members_as_of_by_club_type(date, text[], boolean, text, text) to service_role;

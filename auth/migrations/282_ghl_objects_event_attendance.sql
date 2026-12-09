-- 282_ghl_objects_event_attendance.sql
--
-- GHL object mirror (279), object 4: Event Attendance.
-- abc_calendar_events -> custom_objects.abc_event_attendance, one record per
-- member per booked event (appointments and classes) in the last 180 days.
--
-- Statuses are mirrored as ABC has them. Note: ABC marks most completed
-- appointments "Did Not Attend" unless the trainer checks the member in on
-- the ABC calendar.
-- Contact: the member's email/phone from abc_members, matched in the club's
-- GHL location (email first, then phone). Rebuilt hourly at :45.

create or replace function public.ghl_objects_build_event_attendance(p_since date default current_date - 180)
returns integer
language plpgsql
as $$
declare n integer;
begin
  with ev as (
    select e.*, c.slug, c.ghl_location_id,
           coalesce(e.event_timestamp, e.event_timestamp_local at time zone 'America/Los_Angeles') as at_utc,
           lower(nullif(btrim(m.email), '')) as em,
           public.ghl_phone(coalesce(nullif(btrim(m.mobile_phone), ''), m.primary_phone)) as ph
      from public.abc_calendar_events e
      join public.clubs c on c.club_number = e.club_number
      left join public.abc_members m on m.club_number = e.club_number and m.member_id = e.member_id
     where e.member_id is not null
       and e.event_timestamp_local >= p_since
  ),
  by_email as (
    select distinct on (g.location_id, lower(g.email)) g.location_id, lower(g.email) as em, g.id
      from public.ghl_contacts_v2 g
     where g.email is not null and g.location_id in (select ghl_location_id from ev)
     order by g.location_id, lower(g.email), g.created_at_ghl
  ),
  by_phone as (
    select distinct on (g.location_id, g.phone) g.location_id, g.phone, g.id
      from public.ghl_contacts_v2 g
     where g.phone is not null and g.location_id in (select ghl_location_id from ev)
     order by g.location_id, g.phone, g.created_at_ghl
  ),
  rows_ as (
    select distinct on (ev.club_number, ev.event_id, ev.member_id)
      'custom_objects.abc_event_attendance' as object_key,
      ev.club_number || ':' || ev.event_id || ':' || ev.member_id as source_id,
      ev.slug as location_slug,
      coalesce(e.id, p.id) as ghl_contact_id,
      ev.em as email,
      ev.ph as phone,
      ev.at_utc as occurred_at,
      jsonb_strip_nulls(jsonb_build_object(
        'dealname', coalesce(nullif(btrim(ev.event_name), ''), 'Event') || ' - '
                    || coalesce(nullif(btrim(concat_ws(' ', btrim(ev.member_first_name), btrim(ev.member_last_name))), ''), 'Member')
                    || ' - ' || to_char(ev.event_timestamp_local, 'Mon FMDD, YYYY FMHH12:MI AM'),
        'abc_deal_type', 'event',
        'abc_guid', ev.event_id,
        'eventid', ev.event_id,
        'eventtypeid', nullif(btrim(ev.event_type_id), ''),
        'eventname', nullif(btrim(ev.event_name), ''),
        'category', nullif(btrim(ev.category), ''),
        'eventtimestamp', to_char(ev.event_timestamp_local, 'YYYY-MM-DD'),
        'status', public.ghl_slug(ev.status),
        'attendedstatus', public.ghl_slug(ev.attended_status),
        'duration', ev.duration_minutes::text,
        'employeeid', nullif(btrim(ev.employee_id), ''),
        'locationname', nullif(btrim(ev.location_name), ''),
        'eventtraininglevellevelname', nullif(btrim(ev.training_level), ''),
        'earningscode', nullif(btrim(ev.earnings_code), ''),
        'modifiedtimestamp', public.ghl_date(ev.modified_timestamp_abc),
        'memberid', ev.member_id,
        'clubid', ev.club_number
      )) as properties
    from ev
    left join by_email e on e.location_id = ev.ghl_location_id and e.em = ev.em
    left join by_phone p on p.location_id = ev.ghl_location_id and p.phone = ev.ph
    order by ev.club_number, ev.event_id, ev.member_id, ev.fetched_at desc
  )
  insert into public.ghl_object_records as r
    (object_key, source_id, location_slug, ghl_contact_id, email, phone, occurred_at, properties)
  select * from rows_
  on conflict (object_key, source_id) do update set
    location_slug = excluded.location_slug,
    ghl_contact_id = coalesce(excluded.ghl_contact_id, r.ghl_contact_id),
    email = excluded.email,
    phone = excluded.phone,
    occurred_at = excluded.occurred_at,
    properties = excluded.properties,
    updated_at = now(),
    ghl_sync_attempts = 0,
    ghl_sync_error = null
  where r.properties is distinct from excluded.properties
     or r.location_slug is distinct from excluded.location_slug
     or (excluded.ghl_contact_id is not null and r.ghl_contact_id is distinct from excluded.ghl_contact_id);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.ghl_objects_build_event_attendance(date) from public, anon, authenticated;

select public.ghl_objects_build_event_attendance();

select cron.schedule('ghl-objects-event-attendance', '45 * * * *', $$select public.ghl_objects_build_event_attendance()$$);

notify pgrst, 'reload schema';

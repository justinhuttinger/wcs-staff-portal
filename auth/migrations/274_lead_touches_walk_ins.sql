-- 274_lead_touches_walk_ins.sql
--
-- Walk-ins as Lead Touches. Every kiosk waiver lands in tour_intakes (the
-- /webhooks/tour-intake route); this trigger copies each one into
-- lead_touches (migration 273) as a 'walk_in' touch, and keeps it current as
-- the kiosk's second call fills in the rest and the desk records the outcome.
-- ghl-sync then mirrors it to the GHL Lead Touch object on the contact.
--
-- Needs migration 273 first.
--
-- A trigger rather than a change to the webhook: the kiosk calls twice per
-- person and staff update the row afterwards, so following the row is the
-- simplest way to stay right. It can NEVER fail the kiosk insert: any error
-- is downgraded to a warning.
--
-- Mapping: staff = tour_member (who gave the tour), else given_by_name;
-- form_name = raw.source ('Kiosk Waiver'), else 'Tour Check-In'.
-- Joined / Days to Join are set by the nightly refresh (migration 275).

create or replace function public.lead_touch_from_tour_intake()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
begin
  select coalesce(c.slug, lower(l.name))
    into v_slug
    from public.locations l
    left join public.clubs c on c.ghl_location_id = l.ghl_location_id
   where l.id = new.location_id;

  if v_slug is null then
    return null; -- no club, nothing to attribute it to
  end if;

  insert into public.lead_touches as t (
    source_record_id, source_system, source_type, occurred_at, location_slug,
    ghl_contact_id, contact_name, email, phone,
    form_name, session_source, staff_name, tour_status, tour_outcome,
    pass_days, member_status_at_touch, abc_member_id
  ) values (
    'tour_intake:' || new.id, 'portal_kiosk', 'walk_in', new.received_at, v_slug,
    nullif(btrim(new.ghl_contact_id), ''), nullif(btrim(new.contact_name), ''),
    nullif(btrim(new.contact_email), ''), nullif(btrim(new.contact_phone), ''),
    coalesce(nullif(btrim(new.raw ->> 'source'), ''), 'Tour Check-In'), 'Walk-In',
    coalesce(nullif(btrim(new.tour_member), ''), nullif(btrim(new.given_by_name), '')),
    new.status, new.outcome, new.pass_days, new.member_status_at_tour,
    nullif(btrim(new.abc_member_id), '')
  )
  on conflict (source_record_id) do update set
    location_slug          = excluded.location_slug,
    ghl_contact_id         = coalesce(excluded.ghl_contact_id, t.ghl_contact_id),
    contact_name           = coalesce(excluded.contact_name, t.contact_name),
    email                  = coalesce(excluded.email, t.email),
    phone                  = coalesce(excluded.phone, t.phone),
    form_name              = excluded.form_name,
    staff_name             = coalesce(excluded.staff_name, t.staff_name),
    tour_status            = excluded.tour_status,
    tour_outcome           = coalesce(excluded.tour_outcome, t.tour_outcome),
    pass_days              = coalesce(excluded.pass_days, t.pass_days),
    member_status_at_touch = coalesce(excluded.member_status_at_touch, t.member_status_at_touch),
    abc_member_id          = coalesce(excluded.abc_member_id, t.abc_member_id);

  return null;
exception when others then
  raise warning 'lead_touch_from_tour_intake(%): %', new.id, sqlerrm;
  return null;
end;
$$;

drop trigger if exists tour_intakes_lead_touch on public.tour_intakes;
create trigger tour_intakes_lead_touch
  after insert or update of ghl_contact_id, contact_name, contact_email, contact_phone,
    status, outcome, tour_member, given_by_name, pass_days, member_status_at_tour, abc_member_id, location_id
  on public.tour_intakes
  for each row execute function public.lead_touch_from_tour_intake();

-- Backfill, oldest first so first_touch is right on insert. Applied 2026-12-09
-- for December 2026 only (Justin: "only this month for now"); drop the date
-- filter and re-run to load the rest. Re-running is harmless (keyed on
-- source_record_id).
insert into public.lead_touches (
  source_record_id, source_system, source_type, occurred_at, location_slug,
  ghl_contact_id, contact_name, email, phone,
  form_name, session_source, staff_name, tour_status, tour_outcome,
  pass_days, member_status_at_touch, abc_member_id
)
select
  'tour_intake:' || ti.id, 'portal_kiosk', 'walk_in', ti.received_at, coalesce(c.slug, lower(l.name)),
  nullif(btrim(ti.ghl_contact_id), ''), nullif(btrim(ti.contact_name), ''),
  nullif(btrim(ti.contact_email), ''), nullif(btrim(ti.contact_phone), ''),
  coalesce(nullif(btrim(ti.raw ->> 'source'), ''), 'Tour Check-In'), 'Walk-In',
  coalesce(nullif(btrim(ti.tour_member), ''), nullif(btrim(ti.given_by_name), '')),
  ti.status, ti.outcome, ti.pass_days, ti.member_status_at_tour, nullif(btrim(ti.abc_member_id), '')
from public.tour_intakes ti
join public.locations l on l.id = ti.location_id
left join public.clubs c on c.ghl_location_id = l.ghl_location_id
where ti.received_at >= timestamptz '2026-12-01 00:00 America/Los_Angeles'
order by ti.received_at
on conflict (source_record_id) do nothing;

notify pgrst, 'reload schema';

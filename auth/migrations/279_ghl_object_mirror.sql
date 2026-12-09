-- 279_ghl_object_mirror.sql
--
-- One mirror for every GHL custom object we fill (Day One, Agreement,
-- Recurring Service, Event Attendance, Check-In, POS Sale, PT Acquisition).
-- Each object gets a builder function (SQL, on pg_cron) that writes rows here
-- with the record's GHL properties already formatted; ghl-sync
-- (src/objectMirror/) creates or updates the record in the club's GHL
-- sub-account and links it to the contact. This migration adds the engine
-- plus the first object, Day One. Each later object is one builder.
--
-- No generated columns and no trigger for updated_at: builders set it
-- themselves, and only when the properties or the contact actually change.
-- (A BEFORE trigger sees generated columns as NULL; that bit lead_touches.)
--
-- Rolling window: a builder may set retain_until. Past it, the nightly expire
-- marks the row delete_requested, ghl-sync deletes the GHL record, and the
-- row goes. Rows never pushed are just deleted.

-- ---------------------------------------------------------------------------
-- Formatting helpers (GHL wants option keys, E.164 phones, plain dates).
-- ---------------------------------------------------------------------------
create or replace function public.ghl_slug(p text) returns text
language sql immutable as $$
  select nullif(btrim(regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]+', '_', 'g'), '_'), '')
$$;

create or replace function public.ghl_yes_no(p boolean) returns text
language sql immutable as $$
  select case when p then 'yes' when not p then 'no' end
$$;

create or replace function public.ghl_phone(p text) returns text
language sql immutable as $$
  select case
    when length(d) = 10 then '+1' || d
    when length(d) = 11 and left(d, 1) = '1' then '+' || d
  end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x
$$;

-- Calendar day in Pacific time, YYYY-MM-DD.
create or replace function public.ghl_date(p timestamptz) returns text
language sql stable as $$
  select to_char(p at time zone 'America/Los_Angeles', 'YYYY-MM-DD')
$$;

-- "3:04 PM" in Pacific time.
create or replace function public.ghl_time(p timestamptz) returns text
language sql stable as $$
  select ltrim(to_char(p at time zone 'America/Los_Angeles', 'HH12:MI AM'), '0')
$$;

-- ---------------------------------------------------------------------------
-- The mirror table.
-- ---------------------------------------------------------------------------
create table if not exists public.ghl_object_records (
  id uuid primary key default gen_random_uuid(),
  object_key text not null,          -- e.g. custom_objects.day_one
  source_id text not null,           -- the portal / ABC id it came from
  location_slug text not null,
  ghl_contact_id text,               -- known contact, else matched by email/phone
  email text,
  phone text,
  occurred_at timestamptz,           -- for ordering and the rolling window
  properties jsonb not null,         -- GHL properties, short keys, formatted
  retain_until timestamptz,          -- null = keep
  delete_requested boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ghl_record_id text,
  ghl_synced_at timestamptz,         -- the updated_at that was pushed
  ghl_sync_attempts integer not null default 0,
  ghl_sync_error text,
  ghl_next_try_at timestamptz        -- waiting for a contact: don't retry before
);

create unique index if not exists ghl_object_records_key on public.ghl_object_records (object_key, source_id);
create index if not exists ghl_object_records_queue on public.ghl_object_records (location_slug, occurred_at desc)
  where ghl_sync_attempts < 5;
create index if not exists ghl_object_records_retain on public.ghl_object_records (retain_until)
  where retain_until is not null;

alter table public.ghl_object_records enable row level security;
revoke all on public.ghl_object_records from anon, authenticated;

comment on table public.ghl_object_records is
  'Mirror of GHL custom object records (Day One, ABC objects). Builders fill it from SQL; ghl-sync pushes to GHL.';

-- What ghl-sync still has to do: never pushed, changed since, or to delete.
create or replace view public.v_ghl_object_records_to_push
  with (security_invoker = true) as
  select *
  from public.ghl_object_records
  where ghl_sync_attempts < 5
    and (ghl_next_try_at is null or ghl_next_try_at <= now())
    and (delete_requested or ghl_synced_at is null or updated_at > ghl_synced_at);
revoke all on public.v_ghl_object_records_to_push from anon, authenticated;

-- Rolling window: rows past retain_until go (GHL record first, via ghl-sync).
create or replace function public.ghl_object_records_expire()
returns integer
language plpgsql
as $$
declare n1 integer; n2 integer;
begin
  delete from public.ghl_object_records
   where retain_until < now() and ghl_record_id is null;
  get diagnostics n1 = row_count;
  update public.ghl_object_records
     set delete_requested = true, ghl_sync_attempts = 0, ghl_next_try_at = null
   where retain_until < now() and ghl_record_id is not null and not delete_requested;
  get diagnostics n2 = row_count;
  return n1 + n2;
end;
$$;

-- ---------------------------------------------------------------------------
-- Day One: day_one_appointments -> custom_objects.day_one.
-- Fields match the object made 2026-12-08 (and its Salem samples).
-- ---------------------------------------------------------------------------
create or replace function public.ghl_objects_build_day_one(p_since date default current_date - 180)
returns integer
language plpgsql
as $$
declare n integer;
begin
  with src as (
    select d.*, c.name as club_name
      from public.day_one_appointments d
      left join public.clubs c on c.slug = d.location_slug
     where d.scheduled_date >= p_since
  ),
  rows_ as (
    select
      'custom_objects.day_one' as object_key,
      s.id::text as source_id,
      s.location_slug,
      nullif(btrim(s.ghl_contact_id), '') as ghl_contact_id,
      nullif(lower(btrim(s.contact_email)), '') as email,
      nullif(btrim(s.contact_phone), '') as phone,
      coalesce(s.scheduled_start, s.scheduled_date::timestamp at time zone 'America/Los_Angeles') as occurred_at,
      jsonb_strip_nulls(jsonb_build_object(
        'dealname', 'Day One - ' || coalesce(nullif(btrim(s.contact_name), ''), 'Unnamed member') || ' - '
                    || coalesce(to_char(s.scheduled_start at time zone 'America/Los_Angeles', 'Mon FMDD, YYYY'),
                                to_char(s.scheduled_date, 'Mon FMDD, YYYY')),
        'status', public.ghl_slug(s.status),
        'scheduled_date', to_char(s.scheduled_date, 'YYYY-MM-DD'),
        'scheduled_time', case when s.scheduled_start is not null then
                            public.ghl_time(s.scheduled_start)
                            || coalesce(' - ' || public.ghl_time(s.scheduled_end), '') end,
        'trainer_name', nullif(btrim(s.trainer_name), ''),
        'outcome', public.ghl_slug(s.outcome),
        'pt_sale_type', public.ghl_slug(s.pt_sale_type),
        'why_no_sale', public.ghl_slug(s.why_no_sale),
        'why_no_sale_other', nullif(btrim(s.why_no_sale_other), ''),
        'cancel_reason', nullif(btrim(s.cancel_reason), ''),
        'outcome_recorded_at', public.ghl_date(s.outcome_recorded_at),
        'submitted_by', nullif(btrim(s.submitted_by), ''),
        'notes_for_trainer', nullif(btrim(s.notes_for_trainer), ''),
        'booked_at', public.ghl_date(s.booked_at),
        'booked_by_name', nullif(btrim(s.booked_by_name), ''),
        'rescheduled', public.ghl_yes_no(s.rescheduled_from_id is not null or s.rescheduled_to_id is not null),
        'abc_pt_sale_date', to_char(s.abc_pt_sale_date, 'YYYY-MM-DD'),
        'pt_purchased_in_abc', case when s.abc_pt_sale_date is not null then 'yes'
                                    when s.conversion_checked_at is not null then 'no' end,
        'contact_name', nullif(btrim(s.contact_name), ''),
        'contact_email', nullif(btrim(s.contact_email), ''),
        'contact_phone', public.ghl_phone(s.contact_phone),
        'club', s.club_name,
        'abc_member_guid', nullif(btrim(s.abc_member_id), ''),
        'ghl_appointment_id', s.ghl_appointment_id,
        'ghl_calendar_id', s.ghl_calendar_id,
        'day_one_id', s.id::text
      )) as properties
    from src s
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

revoke execute on function public.ghl_object_records_expire() from public, anon, authenticated;
revoke execute on function public.ghl_objects_build_day_one(date) from public, anon, authenticated;

-- Last 6 months of Day Ones, once.
select public.ghl_objects_build_day_one();

select cron.schedule('ghl-objects-day-one', '1-59/10 * * * *', $$select public.ghl_objects_build_day_one()$$);
select cron.schedule('ghl-objects-expire', '40 11 * * *', $$select public.ghl_object_records_expire()$$);

notify pgrst, 'reload schema';

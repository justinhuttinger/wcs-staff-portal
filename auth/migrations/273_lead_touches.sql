-- 273_lead_touches.sql
--
-- Lead Touch: one row per time a person showed interest in a club. A walk-in
-- at the kiosk, a Facebook lead ad, a website form, and so on. GHL keeps
-- only a first and a latest source per contact, so every touch in between
-- was lost, and walk-ins were never recorded as a source at all. This table
-- keeps all of them. ghl-sync mirrors each row into the GHL custom object
-- custom_objects.lead_touch on the club's sub-account, linked to the contact.
--
-- Writers (each keys its rows on source_record_id, so a re-run never doubles):
--   ghl_submission:<id>      GHL form submissions (Facebook lead ads + GHL forms)    ghl-sync
--   ghl_contact_first:<id>   website contact's original attribution                   ghl-sync
--   tour_intake:<id>         kiosk waiver walk-ins                                     trigger, migration 274
--   wp_entry:<id>            westcoaststrength.com Gravity Forms entries               auth webhook
--
-- first_touch: the person's earliest touch at ANY club (person = email, else
-- the last 10 digits of the phone). Kept right on insert by the triggers
-- below; the nightly refresh (migration 275) re-derives it too.
--
-- GHL mirroring columns (ghl_*) are bookkeeping. A change to them (or to
-- outcome_checked_at) alone does NOT bump updated_at. ghl-sync stores the
-- updated_at it pushed as ghl_synced_at, so "updated_at > ghl_synced_at"
-- means exactly "the touch changed after the version GHL has".

-- The person a touch belongs to: email, else the last 10 digits of the phone.
-- One function so the column and the first-touch trigger can't disagree.
-- (The trigger can't read person_key itself: Postgres fills generated columns
-- AFTER the BEFORE triggers run.)
create or replace function public.lead_touch_person_key(p_email text, p_phone text)
returns text
language sql
immutable
as $$
  select coalesce(
    nullif(lower(btrim(p_email)), ''),
    nullif(right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10), '')
  )
$$;

create table if not exists public.lead_touches (
  id uuid primary key default gen_random_uuid(),
  source_record_id text not null,
  source_system text not null,
  source_type text not null check (source_type in (
    'walk_in', 'facebook_lead_ad', 'website_form', 'quiz', 'phone_call',
    'referral', 'online_join', 'instagram_dm', 'other')),
  occurred_at timestamptz not null,
  location_slug text not null,

  ghl_contact_id text,
  contact_name text,
  email text,
  phone text,
  person_key text generated always as (public.lead_touch_person_key(email, phone)) stored,

  form_name text,
  form_id text,
  page_url text,
  referrer text,
  session_source text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  campaign_id text,
  ad_set_id text,
  ad_id text,
  facebook_lead_id text,
  gclid text,
  fbclid text,
  offer text,

  staff_name text,
  tour_status text,
  tour_outcome text,
  pass_days integer,
  member_status_at_touch text,

  first_touch boolean,
  converted boolean,
  joined_on date,
  days_to_join integer,
  abc_member_id text,
  outcome_checked_at timestamptz,

  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  ghl_record_id text,
  ghl_synced_at timestamptz,
  ghl_sync_attempts integer not null default 0,
  ghl_sync_error text
);

-- Plain (non-partial) unique index: upsert's on_conflict needs one.
create unique index if not exists lead_touches_source_record_id_key on public.lead_touches (source_record_id);
create index if not exists lead_touches_person_key_idx on public.lead_touches (person_key, occurred_at);
create index if not exists lead_touches_location_occurred_idx on public.lead_touches (location_slug, occurred_at desc);
create index if not exists lead_touches_push_idx on public.lead_touches (occurred_at desc)
  where ghl_sync_attempts < 5;

alter table public.lead_touches enable row level security;
-- No policies: service role only (ghl-sync, auth API).

comment on table public.lead_touches is
  'One row per lead touch (walk-in, Facebook lead, website form, ...). Mirrored to GHL custom_objects.lead_touch by ghl-sync.';

-- ---------------------------------------------------------------------------
-- updated_at: bump only when the touch itself changes, not ghl-sync bookkeeping.
-- ---------------------------------------------------------------------------
create or replace function public.lead_touches_touch_updated_at()
returns trigger
language plpgsql
as $$
declare
  -- Bookkeeping only: changing these alone is not a change to the touch.
  -- ghl_contact_id picks which contact the record links to; it is not a field
  -- on the GHL record, so learning it isn't a reason to push again.
  sync_cols text[] := array['ghl_record_id', 'ghl_synced_at', 'ghl_sync_attempts', 'ghl_sync_error',
                            'ghl_contact_id', 'outcome_checked_at', 'updated_at'];
begin
  if (to_jsonb(new) - sync_cols) is distinct from (to_jsonb(old) - sync_cols) then
    new.updated_at := now();
  else
    new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;

drop trigger if exists lead_touches_updated_at on public.lead_touches;
create trigger lead_touches_updated_at
  before update on public.lead_touches
  for each row execute function public.lead_touches_touch_updated_at();

-- ---------------------------------------------------------------------------
-- first_touch on insert: true when no earlier touch exists for the person at
-- any club. A touch that lands out of order (a backfill) un-flags the later
-- one it now precedes.
-- ---------------------------------------------------------------------------
create or replace function public.lead_touches_first_touch_before()
returns trigger
language plpgsql
as $$
declare
  k text := public.lead_touch_person_key(new.email, new.phone);
begin
  if k is null then
    new.first_touch := null;
  else
    new.first_touch := not exists (
      select 1 from public.lead_touches t
      where t.person_key = k
        and t.occurred_at < new.occurred_at
    );
  end if;
  return new;
end;
$$;

create or replace function public.lead_touches_first_touch_after()
returns trigger
language plpgsql
as $$
begin
  if new.person_key is not null and new.first_touch then
    update public.lead_touches t
       set first_touch = false
     where t.person_key = new.person_key
       and t.occurred_at > new.occurred_at
       and t.id <> new.id
       and t.first_touch is distinct from false;
  end if;
  return null;
end;
$$;

drop trigger if exists lead_touches_first_touch_b on public.lead_touches;
create trigger lead_touches_first_touch_b
  before insert on public.lead_touches
  for each row execute function public.lead_touches_first_touch_before();

drop trigger if exists lead_touches_first_touch_a on public.lead_touches;
create trigger lead_touches_first_touch_a
  after insert on public.lead_touches
  for each row execute function public.lead_touches_first_touch_after();

-- ---------------------------------------------------------------------------
-- What ghl-sync still has to push: never pushed, or changed since the push.
-- (A view because PostgREST can't compare two columns in a filter.)
-- ---------------------------------------------------------------------------
create or replace view public.v_lead_touches_to_push as
  select *
  from public.lead_touches
  where ghl_sync_attempts < 5
    and (ghl_synced_at is null or updated_at > ghl_synced_at);

notify pgrst, 'reload schema';

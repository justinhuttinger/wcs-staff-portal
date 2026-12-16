-- 293_marketing_admin_leads_email.sql
-- Marketing instance, round two: admin settings (budget targets, editable
-- categories), lead rows for the leads reports, and portal email sends that go
-- out one contact at a time through each club's GoHighLevel location.
-- Everything is read and written through /marketing-hub with the service role.

-- Free-form settings, e.g. key 'categories' = ["Paid Social (Meta)", ...].
create table if not exists mkt_settings (
  key         text primary key,
  value       jsonb not null,
  updated_by  uuid,
  updated_at  timestamptz not null default now()
);

-- Annual budget targets, set top-down in Marketing Admin.
--   dimension 'total'    key 'all'                one number for the year
--   dimension 'club'     key <club slug | 'all'>  what each club (or corporate) gets
--   dimension 'category' key <category>           what each kind of spend gets
--   dimension 'cell'     key '<category>|<club>'  the annual category x club grid
-- The month-by-month plan stays in mkt_budget_lines; Admin can spread the
-- annual grid into it.
create table if not exists mkt_budget_targets (
  id          uuid primary key default gen_random_uuid(),
  year        int not null check (year between 2020 and 2100),
  dimension   text not null check (dimension in ('total', 'club', 'category', 'cell')),
  key         text not null,
  amount      numeric(12,2) not null default 0 check (amount >= 0),
  notes       text,
  updated_by  uuid,
  updated_at  timestamptz not null default now(),
  unique (year, dimension, key)
);

-- One email blast written in the portal.
create table if not exists mkt_email_sends (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  subject          text not null,
  preheader        text,
  html             text not null,
  from_email       text,
  audience         jsonb not null default '{}',  -- { clubs: [], tags_any: [], tags_none: [] }
  status           text not null default 'draft'
                   check (status in ('draft', 'building', 'ready', 'sending', 'paused', 'sent', 'failed', 'cancelled')),
  scheduled_at     timestamptz,
  error            text,
  recipients_count int not null default 0,
  built_at         timestamptz,
  started_at       timestamptz,
  finished_at      timestamptz,
  stats_synced_at  timestamptz,
  created_by       uuid,
  created_by_name  text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists idx_mkt_email_sends_created on mkt_email_sends(created_at desc);

-- Who a send goes to, and what happened.
create table if not exists mkt_email_recipients (
  id               uuid primary key default gen_random_uuid(),
  send_id          uuid not null references mkt_email_sends(id) on delete cascade,
  location_slug    text not null,
  contact_id       text not null,
  email            text not null,
  first_name       text,
  status           text not null default 'queued'
                   check (status in ('queued', 'sent', 'failed', 'skipped')),
  error            text,
  message_id       text,
  conversation_id  text,
  delivery_status  text,              -- GHL's own: delivered | opened | clicked | failed | undelivered | ...
  sent_at          timestamptz,
  status_checked_at timestamptz,
  unsub_token      uuid not null default gen_random_uuid(),
  unsubscribed_at  timestamptz,
  unique (send_id, email)
);
create index if not exists idx_mkt_email_recipients_send on mkt_email_recipients(send_id, status);
create unique index if not exists idx_mkt_email_recipients_token on mkt_email_recipients(unsub_token);
create index if not exists idx_mkt_email_recipients_unsub on mkt_email_recipients(email) where unsubscribed_at is not null;

alter table mkt_settings          enable row level security;
alter table mkt_budget_targets    enable row level security;
alter table mkt_email_sends       enable row level security;
alter table mkt_email_recipients  enable row level security;

-- One row per membership-pipeline opportunity created in the window, with the
-- same source bucket Lead Sources uses (real attribution) and the website
-- attribution behind it. Aggregated in JS (lib/marketingLeads.js).
create or replace function mkt_lead_rows(p_start date, p_end date)
returns table (
  lead_day date, club text, source text, stage_position int, status text,
  medium text, session_source text, page text,
  utm_source text, utm_medium text, utm_campaign text
)
language sql stable
as $$
  select
    (o.created_at_ghl at time zone 'America/Los_Angeles')::date,
    l.slug::text,
    public.analytics_lead_source_bucket(
      c.attribution_source,
      case when public.marketing_is_kiosk_contact(c.attribution_source, c.last_attribution_source)
           then 'Kiosk Waiver' else c.source end,
      s.position >= 2),
    s.position::int,
    o.status::text,
    c.attribution_source->>'medium',
    c.attribution_source->>'sessionSource',
    nullif(regexp_replace(split_part(coalesce(c.attribution_source->>'url', ''), '?', 1), '^https?://(www\.)?', ''), ''),
    c.attribution_source->>'utmSource',
    c.attribution_source->>'utmMedium',
    coalesce(c.attribution_source->>'campaign', c.attribution_source->>'utmCampaign')
  from public.ghl_opportunities_v2 o
  join public.ghl_locations l on l.id = o.location_id
  join public.ghl_pipelines p on p.id = o.pipeline_id
  join public.ghl_pipeline_stages s on s.id = o.stage_id
  left join public.ghl_contacts_v2 c on c.id = o.contact_id
  where p.name in ('Membership Pipeline', 'Standard Member Pipeline')
    and o.created_at_ghl >= p_start and o.created_at_ghl < (p_end + 1)
  order by o.id   -- stable order: the API pages through this with range()
$$;

-- Tags in use, for the audience picker. p_clubs null = every club.
create or replace function mkt_contact_tags(p_clubs text[] default null)
returns table (tag text, contacts bigint)
language sql stable
as $$
  select lower(t) as tag, count(*)
  from public.ghl_contacts_v2 c
  join public.ghl_locations l on l.id = c.location_id
  cross join lateral unnest(coalesce(c.tags, '{}'::text[])) t
  where (p_clubs is null or l.slug = any(p_clubs))
  group by lower(t)
  order by 2 desc
  limit 500
$$;

-- Who an email send would reach, from the GHL mirror: one row per address
-- (a person in two clubs gets it once), never anyone on DND or who used an
-- unsubscribe link from a portal email. GHL re-checks its own per-channel
-- email DND when each message is sent.
create or replace function mkt_email_audience(
  p_clubs text[], p_tags_any text[] default null, p_tags_none text[] default null, p_created_after date default null
)
returns table (location_slug text, contact_id text, email text, first_name text)
language sql stable
as $$
  select distinct on (lower(trim(c.email)))
    l.slug::text, c.id, lower(trim(c.email)), c.first_name
  from public.ghl_contacts_v2 c
  join public.ghl_locations l on l.id = c.location_id
  where l.slug = any(p_clubs)
    and coalesce(c.dnd, false) = false
    and c.email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    and (p_tags_any is null or cardinality(p_tags_any) = 0
         or exists (select 1 from unnest(coalesce(c.tags, '{}'::text[])) t where lower(t) = any(p_tags_any)))
    and (p_tags_none is null or cardinality(p_tags_none) = 0
         or not exists (select 1 from unnest(coalesce(c.tags, '{}'::text[])) t where lower(t) = any(p_tags_none)))
    and (p_created_after is null or c.created_at_ghl >= p_created_after)
    and not exists (
      select 1 from public.mkt_email_recipients r
      where r.unsubscribed_at is not null and r.email = lower(trim(c.email)))
  order by lower(trim(c.email)), c.updated_at_ghl desc nulls last
$$;

-- 292_marketing_instance.sql
-- The Marketing instance of the portal (owner-only for now): budgeting,
-- a marketing calendar, brand voices and the Claude copy generator.
-- Everything is read and written through /marketing-hub with the service role.

-- Planned spend: one row per month x category x club.
create table if not exists mkt_budget_lines (
  id            uuid primary key default gen_random_uuid(),
  month         date not null,                    -- first day of the month
  category      text not null,
  location_slug text not null default 'all',      -- club slug, or 'all' (corporate / split)
  amount        numeric(12,2) not null default 0,
  notes         text,
  created_by    uuid,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (month, category, location_slug)
);
create index if not exists idx_mkt_budget_lines_month on mkt_budget_lines(month);

-- Actual spend entered by hand or imported from CSV ("paid X for Y").
-- Meta and Google ad spend is NOT stored here; it is read live from the APIs.
create table if not exists mkt_expenses (
  id              uuid primary key default gen_random_uuid(),
  spent_on        date not null,
  payee           text not null,
  description     text,
  amount          numeric(12,2) not null,
  category        text not null default 'Other',
  location_slug   text not null default 'all',
  channel         text,
  payment_method  text,
  invoice_ref     text,
  receipt_path    text,                           -- private bucket 'marketing-receipts'
  receipt_name    text,
  source          text not null default 'manual', -- manual | csv
  created_by      uuid,
  created_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists idx_mkt_expenses_spent_on on mkt_expenses(spent_on desc);
create index if not exists idx_mkt_expenses_category on mkt_expenses(category);
create index if not exists idx_mkt_expenses_location on mkt_expenses(location_slug);

-- Marketing calendar.
create table if not exists mkt_calendar_events (
  id             uuid primary key default gen_random_uuid(),
  title          text not null,
  description    text,
  kind           text not null default 'other',   -- campaign | social_post | email | sms | promo | event | photo_shoot | video_shoot | print | ad_launch | deadline | meeting | blog | other
  channel        text,                            -- meta | google | instagram | tiktok | email | sms | web | print | in_club | radio | other
  status         text not null default 'planned', -- idea | planned | in_progress | scheduled | live | done | cancelled
  priority       text not null default 'normal',  -- low | normal | high
  location_slugs text[] not null default '{}',    -- [] = every club
  all_day        boolean not null default true,
  starts_at      timestamptz not null,
  ends_at        timestamptz,
  recurrence     jsonb,                           -- { freq: daily|weekly|monthly|yearly, interval, until, count }
  color          text,
  owner_name     text,
  budget         numeric(12,2),
  link_url       text,
  tags           text[] not null default '{}',
  checklist      jsonb not null default '[]',     -- [{ text, done }]
  created_by     uuid,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists idx_mkt_calendar_starts on mkt_calendar_events(starts_at);

-- Brand voices the copy generator writes in.
create table if not exists mkt_brand_voices (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  is_default    boolean not null default false,
  summary       text,                             -- who we are, in a paragraph
  audience      text,                             -- who we talk to
  personality   text[] not null default '{}',     -- tone traits
  do_list       text[] not null default '{}',
  dont_list     text[] not null default '{}',
  vocabulary    text[] not null default '{}',     -- words and phrases we use
  banned_words  text[] not null default '{}',
  sample_copy   text,                             -- copy that sounds like us
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Every generation, so good copy can be found and reused.
create table if not exists mkt_copy_generations (
  id          uuid primary key default gen_random_uuid(),
  voice_id    uuid references mkt_brand_voices(id) on delete set null,
  format      text not null,
  brief       jsonb not null default '{}',
  output      jsonb not null default '{}',
  favorite    boolean not null default false,
  created_by  uuid,
  created_at  timestamptz not null default now()
);
create index if not exists idx_mkt_copy_generations_created on mkt_copy_generations(created_at desc);

alter table mkt_budget_lines      enable row level security;
alter table mkt_expenses          enable row level security;
alter table mkt_calendar_events   enable row level security;
alter table mkt_brand_voices      enable row level security;
alter table mkt_copy_generations  enable row level security;

-- A starting voice, written from the brand notes the blog generator already uses.
insert into mkt_brand_voices (name, is_default, summary, audience, personality, do_list, dont_list, vocabulary, banned_words)
select 'West Coast Strength', true,
  'West Coast Strength is a family of Oregon gyms built on community, real coaching and showing up for each other.',
  'Adults in our Oregon towns, from first-timers nervous about walking into a gym to lifelong lifters.',
  array['friendly', 'encouraging', 'knowledgeable', 'community-focused', 'practical'],
  array['Write for humans first', 'Be specific about what the member gets', 'Sound like a coach who knows your name'],
  array['Hype or salesy pressure', 'Em-dashes', 'Shaming bodies or "before and after" framing'],
  array['community', 'coaching', 'show up'],
  array['no pain no gain', 'beach body']
where not exists (select 1 from mkt_brand_voices);

-- Marketing instance, round four: daily Microsoft Clarity snapshots for the
-- website report. Clarity's export API only reaches back 3 days, so the API
-- saves one row per day per dimension ('' = site totals, URL, Device,
-- Channel, Source) and the report adds days up. Service role only.
create table if not exists public.mkt_clarity_snapshots (
  day date not null,
  dimension text not null default '',
  num_days int not null default 1,
  payload jsonb not null,
  pulled_at timestamptz not null default now(),
  primary key (day, dimension)
);
alter table public.mkt_clarity_snapshots enable row level security;

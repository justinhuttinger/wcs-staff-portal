-- Marketing Ideas: Claude-made campaign ideas (with scripts, copy and shot
-- lists), the trend research they draw on, and each generation run.
create table if not exists public.mkt_trend_reports (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'running',          -- running | done | error
  focus text,
  report jsonb,                                     -- { summary, trends[], moments[] }
  sources jsonb not null default '[]'::jsonb,       -- every page the research read
  error text,
  model text,
  searches int,
  created_by uuid,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists mkt_trend_reports_created_idx on public.mkt_trend_reports (created_at desc);

create table if not exists public.mkt_idea_runs (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'running',          -- running | done | error
  stage text,                                       -- what it is doing now, for the screen
  brief jsonb not null default '{}'::jsonb,
  trend_report_id uuid references public.mkt_trend_reports(id) on delete set null,
  seed_idea_id uuid,
  error text,
  model text,
  idea_count int not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists mkt_idea_runs_created_idx on public.mkt_idea_runs (created_at desc);

create table if not exists public.mkt_ideas (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.mkt_idea_runs(id) on delete set null,
  title text not null,
  format text,
  goal text,
  location_slugs text[] not null default '{}',
  data jsonb not null,                              -- the whole idea: script, copy, shot list…
  status text not null default 'new',              -- new | liked | in_production | used | passed
  rating smallint not null default 0,              -- -1, 0, 1
  notes text,
  made jsonb not null default '[]'::jsonb,          -- what was made from it: [{ kind, id, at }]
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mkt_ideas_created_idx on public.mkt_ideas (created_at desc);
create index if not exists mkt_ideas_status_idx on public.mkt_ideas (status);
create index if not exists mkt_ideas_run_idx on public.mkt_ideas (run_id);

alter table public.mkt_trend_reports enable row level security;
alter table public.mkt_idea_runs enable row level security;
alter table public.mkt_ideas enable row level security;

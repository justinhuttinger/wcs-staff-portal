-- Marketing instance → Social: Facebook + Instagram posts the portal publishes
-- on a schedule, and assignments that collect photos and videos through an
-- upload link (no portal login needed).
--
-- Media lives in the public `marketing-social` bucket: Instagram fetches each
-- file from its URL when it publishes, so the files must be reachable without
-- a token. Paths are random, and nothing in the bucket is listed publicly.

create table if not exists mkt_social_assignments (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  brief text,
  location_slug text not null default 'all',
  assignee_name text,
  assignee_contact text,
  post_type text not null default 'feed' check (post_type in ('feed','reel','story','carousel')),
  platforms text[] not null default array['facebook','instagram'],
  due_date date,
  post_on date,
  status text not null default 'open' check (status in ('open','submitted','done','cancelled')),
  upload_token uuid not null unique default gen_random_uuid(),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mkt_social_assignments_status_idx on mkt_social_assignments (status, due_date);

create table if not exists mkt_social_posts (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid references mkt_social_assignments(id) on delete set null,
  location_slug text not null default 'all',
  page_id text,
  page_name text,
  ig_user_id text,
  ig_username text,
  platforms text[] not null default array['facebook','instagram'],
  post_type text not null default 'feed' check (post_type in ('feed','reel','story','carousel','text')),
  caption text,
  first_comment text,
  link text,
  media jsonb not null default '[]'::jsonb,
  status text not null default 'draft'
    check (status in ('draft','in_review','approved','scheduled','publishing','posted','partial','failed','cancelled')),
  scheduled_at timestamptz,
  published_at timestamptz,
  results jsonb not null default '{}'::jsonb,
  error text,
  submitted_by text,
  submitter_note text,
  review_note text,
  stats jsonb,
  stats_at timestamptz,
  created_by uuid,
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mkt_social_posts_status_idx on mkt_social_posts (status, scheduled_at);
create index if not exists mkt_social_posts_sched_idx on mkt_social_posts (scheduled_at);
create index if not exists mkt_social_posts_assignment_idx on mkt_social_posts (assignment_id);

alter table mkt_social_assignments enable row level security;
alter table mkt_social_posts enable row level security;

insert into storage.buckets (id, name, public, file_size_limit)
values ('marketing-social', 'marketing-social', true, 524288000)
on conflict (id) do update set public = true;

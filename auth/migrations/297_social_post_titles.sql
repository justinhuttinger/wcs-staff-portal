-- Social: a name for each post (shown in the planner and on its upload link),
-- and an upload link that belongs to one post, so what people send lands in
-- that post instead of making a new one.
alter table public.mkt_social_posts add column if not exists title text;
alter table public.mkt_social_assignments
  add column if not exists post_id uuid references public.mkt_social_posts(id) on delete set null;
create index if not exists mkt_social_assignments_post_idx on public.mkt_social_assignments (post_id);

-- Social uploads: extra photos/videos sent for a single-photo post are kept as
-- options to choose from instead of turning the post into a carousel, and a
-- decline note lives on the upload link itself.
alter table public.mkt_social_posts
  add column if not exists options jsonb not null default '[]'::jsonb;
alter table public.mkt_social_assignments
  add column if not exists last_note text;

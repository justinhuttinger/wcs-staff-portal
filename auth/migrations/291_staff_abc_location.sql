-- 291_staff_abc_location.sql
-- Which club's ABC Financial login the ABC tile opens for this person when they
-- use the portal in a plain browser (not the Portal app, which always uses the
-- machine's own ABC link). Set by an admin in Admin > Staff; staff cannot
-- change it themselves. NULL means "their primary location".
-- Idempotent.

alter table public.staff
  add column if not exists abc_location_id uuid
    references public.locations(id) on delete set null;

notify pgrst, 'reload schema';

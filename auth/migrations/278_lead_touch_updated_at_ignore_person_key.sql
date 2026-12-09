-- 278_lead_touch_updated_at_ignore_person_key.sql
--
-- Fix: every Lead Touch was re-pushed to GHL every 10 minutes and the
-- backlog never drained (the same ~300 rows "updated" each run).
--
-- lead_touches_touch_updated_at() (273) bumps updated_at when anything but
-- the bookkeeping columns changes. Postgres fills STORED generated columns
-- after BEFORE triggers run, so in the trigger NEW.person_key is always NULL
-- and the comparison saw a change on every update, including ghl-sync's own
-- "synced" write. updated_at then passed ghl_synced_at and the row was queued
-- again. person_key is derived from email and phone, which are still
-- compared, so leaving it out loses nothing.

create or replace function public.lead_touches_touch_updated_at()
returns trigger
language plpgsql
as $$
declare
  -- Bookkeeping only: changing these alone is not a change to the touch.
  -- ghl_contact_id picks which contact the record links to; it is not a field
  -- on the GHL record, so learning it isn't a reason to push again.
  -- person_key is generated (NULL here, filled after this trigger) and follows
  -- email/phone, which are compared.
  sync_cols text[] := array['ghl_record_id', 'ghl_synced_at', 'ghl_sync_attempts', 'ghl_sync_error',
                            'ghl_contact_id', 'outcome_checked_at', 'updated_at', 'person_key'];
begin
  if (to_jsonb(new) - sync_cols) is distinct from (to_jsonb(old) - sync_cols) then
    new.updated_at := now();
  else
    new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;

notify pgrst, 'reload schema';

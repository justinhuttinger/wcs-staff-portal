-- 289_audit_log_autofill_relabel.sql
-- The first version of the activity tracker logged the kiosk launcher's
-- automatic credential look-ups (filling webmail / GHL sign-in pages) as
-- "Viewed Vault › Credentials", which read like a person opening the vault.
-- The tracker now records them as kind 'autofill'. This relabels the rows
-- written before that change. Only launcher rows are touched; the portal
-- never reads /vault/credentials. Safe to re-run.

UPDATE audit_log
SET metadata = metadata
  || jsonb_build_object(
       'kind', 'autofill',
       'autofill', true,
       'label', 'Kiosk auto-fill lookup · ' || coalesce(metadata->'query'->>'service', 'all logins')
     )
  || CASE WHEN metadata->'query'->>'service' IS NOT NULL
          THEN jsonb_build_object('service', metadata->'query'->>'service')
          ELSE '{}'::jsonb END
WHERE target = '/vault/credentials'
  AND event_type LIKE 'api.view%'
  AND metadata->>'client' = 'launcher'
  AND metadata->>'kind' = 'read';

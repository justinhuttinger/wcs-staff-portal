-- 269_retention_events_views.sql
-- Click2Save was retired on 2026-12-01 for our own Cancel Tool (wcs-save
-- Worker, rows in save_requests). Reporting (Cancels report, KPI "cancel
-- tool utilization", Attrition Analysis reasons) read only the Click2Save
-- views, so from December they went quiet. These two views put both sources
-- in the shape the Click2Save views already had, so the reports keep the same
-- numbers and the same reason / offer names across the switch.
--
-- Click2Save rows are kept in full: requests made before the switch still
-- take effect for weeks afterwards and still count.
--
-- Cancel Tool rows:
--   CANCEL  outcome 'cancelled' (the tool cancelled in ABC), or a request
--           Justin Huttinger resolved (needs_staff / failed). He finishes
--           those cancels in the ABC backend, and they count as the tool.
--   OFFER   outcome 'saved' (member accepted a save offer).
--   Dry-run rows and rows before 2026-11-30 (live tests) never count.
--
-- Reason and offer names are mapped onto the Click2Save vocabulary (ABC
-- cancel code names; MONETARY / FREEZE / POS) so the lists don't split one
-- reason into two labels at the switch.

CREATE OR REPLACE VIEW retention_events AS
SELECT
  'click2save'::text   AS source,
  e.request_id,
  e.request_type,
  e.occurred_at,
  e.received_at,
  e.club_code,
  e.member_id,
  e.member_email,
  e.agreement_id,
  e.cancel_code,
  e.cancel_reason
FROM click2save_events_expanded e
UNION ALL
SELECT
  'cancel_tool'::text  AS source,
  r.id::text           AS request_id,
  CASE WHEN r.outcome = 'saved' THEN 'OFFER' ELSE 'CANCEL' END AS request_type,
  COALESCE(r.completed_at, r.created_at) AS occurred_at,
  COALESCE(r.completed_at, r.created_at) AS received_at,
  r.club_number        AS club_code,
  r.member_id,
  r.email              AS member_email,
  NULL::text           AS agreement_id,
  CASE WHEN r.outcome = 'saved' THEN NULL ELSE sr.abc_cancel_code END AS cancel_code,
  CASE WHEN r.outcome = 'saved' THEN NULL ELSE
    CASE sr.abc_cancel_code
      WHEN 'CMO' THEN 'Move'
      WHEN 'CMV' THEN 'Move'
      WHEN 'CNU' THEN 'Insufficient Usage'
      WHEN 'CFH' THEN 'Financial Hardship'
      WHEN 'CJC' THEN 'Joined Another Club'
      WHEN 'CHG' THEN 'Equip @ Home'
      WHEN 'CDO' THEN 'Medical'
      WHEN 'CSF' THEN 'Unhappy With Facility'
      WHEN 'CMI' THEN 'Military'
      WHEN 'CUB' THEN 'Billing Issue'
      ELSE r.reason_label
    END
  END AS cancel_reason
FROM save_requests r
LEFT JOIN save_reasons sr ON sr.id = r.reason_id
WHERE r.dry_run = false
  -- Live from 2026-11-30 (Pacific); earlier rows are the October test member.
  AND COALESCE(r.completed_at, r.created_at) >= '2026-11-30 08:00+00'
  AND (
    r.outcome IN ('cancelled', 'saved')
    -- Justin Huttinger (staff id): staff-routed requests he finished in ABC.
    OR (r.outcome IN ('needs_staff', 'failed')
        AND r.resolved_by = '27c2833e-d328-47dc-8d9b-80ed1e1d7b82'::uuid)
  );

-- One row per accepted save option, both sources.
CREATE OR REPLACE VIEW retention_offers AS
SELECT
  'click2save'::text AS source,
  o.request_id,
  o.received_at,
  o.club_code,
  o.member_id,
  o.offer_subtype
FROM click2save_offers o
UNION ALL
SELECT
  'cancel_tool'::text AS source,
  r.id::text          AS request_id,
  COALESCE(r.completed_at, r.created_at) AS received_at,
  r.club_number       AS club_code,
  r.member_id,
  CASE r.offer_snapshot->>'offer_type'
    WHEN 'dues_discount' THEN 'MONETARY'
    WHEN 'freeze'        THEN 'FREEZE'
    WHEN 'perk'          THEN 'POS'
    ELSE 'MANUAL'
  END AS offer_subtype
FROM save_requests r
WHERE r.dry_run = false
  AND COALESCE(r.completed_at, r.created_at) >= '2026-11-30 08:00+00'
  AND r.outcome = 'saved';

GRANT SELECT ON retention_events, retention_offers TO service_role;

notify pgrst, 'reload schema';

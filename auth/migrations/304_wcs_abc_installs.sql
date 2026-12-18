-- 304_wcs_abc_installs.sql
-- WCS ABC version check-ins + each club's plan list, for the portal admin.
--
-- wcs_abc_installs: every WCS ABC (0.0.30+) reports install_id, club and
-- version on startup and every 15 min (POST /launcher/abc-heartbeat), so
-- Admin > Force Update shows how many are on the newest release. Separate from
-- launcher_installs: the Portal launcher on the same PC shares the install_id.
--
-- abc_club_plan_lists: the plan names WCS ABC saw on a club's "Select an
-- Agreement Plan" screen (POST /launcher/abc-plan-list), for the preview in
-- Admin > WCS ABC Plan Picker. The picker settings themselves are JSON in
-- app_config under 'abc_plan_picker'.

CREATE TABLE IF NOT EXISTS wcs_abc_installs (
  install_id    text PRIMARY KEY,
  hostname      text,
  location      text,
  app_version   text,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wcs_abc_installs_last_seen
  ON wcs_abc_installs(last_seen_at DESC);

CREATE TABLE IF NOT EXISTS abc_club_plan_lists (
  club_number text PRIMARY KEY,
  names       jsonb NOT NULL DEFAULT '[]'::jsonb,
  seen_at     timestamptz NOT NULL DEFAULT now()
);

-- Service-role-only access (RLS on, no policy), as in migration 035.
ALTER TABLE wcs_abc_installs    ENABLE ROW LEVEL SECURITY;
ALTER TABLE abc_club_plan_lists ENABLE ROW LEVEL SECURITY;

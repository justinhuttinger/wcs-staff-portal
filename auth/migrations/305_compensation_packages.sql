-- 305_compensation_packages.sql
-- HR > (pick a person) > Compensation package.
--
-- A manager builds a package from a position template (front desk, standard
-- employee, personal trainer, manager, Group X instructor; the templates live
-- in auth/src/config/compensationTemplates.js), adjusts or omits line items,
-- adds bonuses with how each is earned, and the portal renders a PDF they can
-- download, print or email.
--
-- items   : [{ key, label, type, amount, unit, details, included, edited, custom }]
--           every line, including the ones left off (included = false), so the
--           file shows what was offered and what was changed from standard.
-- bonuses : [{ title, amount, frequency, how_earned }]
-- pdf_url : data:application/pdf;base64,... as hr_documents stores it.

CREATE TABLE IF NOT EXISTS compensation_packages (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id         text,
  employee_name     text NOT NULL,
  employee_email    text,
  location_slug     text,
  role_type         text NOT NULL,
  position_title    text,
  employment_type   text,
  effective_date    date,
  items             jsonb NOT NULL DEFAULT '[]'::jsonb,
  bonuses           jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes             text,
  terms             text,
  manager_signature text,
  manager_name      text,
  submitted_by      uuid,
  pdf_url           text,
  emailed_to        text,
  emailed_at        timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_compensation_packages_location
  ON compensation_packages(location_slug, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_compensation_packages_worker
  ON compensation_packages(worker_id);

-- Service-role-only access (RLS on, no policy), as in migration 035.
ALTER TABLE compensation_packages ENABLE ROW LEVEL SECURITY;

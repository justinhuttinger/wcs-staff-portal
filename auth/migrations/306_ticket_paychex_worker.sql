-- 306_ticket_paychex_worker.sql
-- New Hire Form tickets can send the hire into Paychex
-- (POST /ticketing/:id/paychex-worker). These record that it happened, so the
-- ticket shows it and a second push is refused.

ALTER TABLE tickets ADD COLUMN IF NOT EXISTS paychex_worker_id  text;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS paychex_company_id text;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS paychex_pushed_at  timestamptz;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS paychex_pushed_by  uuid;

-- 288_audit_log_activity_indexes.sql
-- Admin › Activity now records every signed-in action (writes, plus reads of
-- reports / analytics / exports / HR files / the vault), with the details in
-- audit_log.metadata. No new columns: the tracker works without this file.
-- These indexes only keep the Activity page's filters fast as the table grows.
-- Safe to re-run.

CREATE INDEX IF NOT EXISTS idx_audit_log_kind_created
  ON audit_log ((metadata->>'kind'), created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_area_created
  ON audit_log ((metadata->>'area'), created_at DESC);

-- Optional retention: uncomment to keep a year of activity.
-- DELETE FROM audit_log WHERE created_at < now() - interval '365 days';

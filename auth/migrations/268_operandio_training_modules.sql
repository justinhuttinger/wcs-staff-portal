-- 268: per-module progress on Operandio training assignments.
--
-- WHY. Observation courses (trainer sign-offs) were invisible to the Training
-- report: usersTrainingCourses silently leaves them out, so the sync now finds
-- them through userTrainingAssessments and fetches each one directly. Once in,
-- Operandio's own percentComplete is not usable for them -- it reads 100 when a
-- trainer SKIPS sign-offs, and a skipped sign-off means the person was never
-- trained on it. So the sync stores the module breakdown and the report counts
-- trained modules itself.
--
--   modules_total    modules in the course
--   modules_done     completed and NOT skipped
--   modules_skipped  marked skipped (counted as not trained)
--   modules          [{ id, name, completed_at, skipped }] in course order

alter table operandio_training_assignments
  add column if not exists modules_total   int,
  add column if not exists modules_done    int,
  add column if not exists modules_skipped int,
  add column if not exists modules         jsonb not null default '[]'::jsonb;

comment on column operandio_training_assignments.modules_done is
  'Modules completed and not skipped. For observation courses this is the number of sign-offs a trainer actually trained; Operandio percent_complete counts skips as done.';

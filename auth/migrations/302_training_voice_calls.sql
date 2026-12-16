-- Training simulator: practice sales calls. The trainee talks in the browser
-- to an ElevenLabs voice agent playing a practice GHL lead; the transcript is
-- graded with the WCS University rubric. Practice only: nothing is written
-- back to GHL and no University milestones are touched.
-- Server-only table (RLS on, no policies; the API uses the service role).
-- Idempotent.

create table if not exists public.training_calls (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null,
  call_type text not null,
  difficulty text not null,
  persona jsonb not null default '{}'::jsonb,
  conversation_id text unique,
  status text not null default 'started'
    check (status in ('started', 'processing', 'graded', 'too_short', 'failed')),
  transcript text,
  grade jsonb,
  duration_secs int,
  created_at timestamptz not null default now(),
  graded_at timestamptz
);

create index if not exists training_calls_staff_idx
  on public.training_calls (staff_id, created_at desc);

alter table public.training_calls enable row level security;

notify pgrst, 'reload schema';

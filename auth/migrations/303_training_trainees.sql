-- Training: track the person training, not the portal login.
--
-- A GM (or a lead) is usually the one signed in to the portal while a staff
-- member uses Training, and the GM one day may be a lead the next. So every
-- practice attempt and call now records a TRAINEE: an employee picked from
-- the club's ABC employee list (abc_employees) when Training opens.
--
-- A trainee can also get a personal link (/training.html?link=...) that opens
-- Training as them with no portal sign-in, so they can keep training when no
-- manager is around. Only a SHA-256 hash of the link's secret is stored here;
-- a manager can replace it (old link stops working) or turn it off.
--
-- staff_id on attempts and calls stays as "who was signed in" and becomes
-- nullable, because a personal-link session has no portal sign-in.
-- Older rows keep trainee_id null and still count for the signed-in person.
--
-- Server-only tables (RLS on, no policies; the API uses the service role).
-- Idempotent.

create table if not exists public.training_trainees (
  id uuid primary key default gen_random_uuid(),
  club_number text not null,
  abc_employee_id text,
  name text not null,
  link_hash text unique,
  link_created_at timestamptz,
  link_created_by uuid,
  last_active_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists training_trainees_employee_idx
  on public.training_trainees (club_number, abc_employee_id)
  where abc_employee_id is not null;

alter table public.training_trainees enable row level security;

alter table public.training_attempts add column if not exists trainee_id uuid references public.training_trainees(id) on delete set null;
alter table public.training_calls add column if not exists trainee_id uuid references public.training_trainees(id) on delete set null;
alter table public.training_attempts alter column staff_id drop not null;
alter table public.training_calls alter column staff_id drop not null;

create index if not exists training_attempts_trainee_idx
  on public.training_attempts (trainee_id, mission_key) where trainee_id is not null;
create index if not exists training_calls_trainee_idx
  on public.training_calls (trainee_id, created_at desc) where trainee_id is not null;

notify pgrst, 'reload schema';

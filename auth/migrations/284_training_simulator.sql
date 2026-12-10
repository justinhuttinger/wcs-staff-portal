-- Training simulator PR 1: practice missions in look-alike CRM / front desk
-- screens, graded by rules (services/training/checks.js).
-- Spec: docs/superpowers/specs/2026-12-10-training-simulator-design.md
--
-- 1. The 'training' tile, ON for every built-in role (everyone practices).
--    `do nothing` on conflict so a later admin toggle is never overwritten.
-- 2. training_missions: editable config (prompt, seed, checks), no redeploy.
-- 3. training_paths / training_assignments: role paths (used from PR 6).
-- 4. training_attempts: one row per try. `world` is the seed the server built;
--    grading reads contacts from it, never from the posted state.
-- 5. First mission: reply to a new web lead.
--
-- Service-role only (RLS on, no policies), like the other portal tables.
-- Idempotent.

insert into permission_catalog (perm_key, label, category, min_tier) values
  ('training', 'Training', 'Tools', 'team_member')
on conflict (perm_key) do nothing;

insert into role_tool_visibility (role, tool_key, visible)
select r.role, 'training', true
from (values ('team_member'), ('lead'), ('manager'), ('marketing'), ('director'), ('corporate'), ('admin')) as r(role)
on conflict (role, tool_key) do nothing;

create table if not exists public.training_missions (
  key text primary key,
  system text not null check (system in ('crm', 'abc', 'call')),
  title text not null,
  config jsonb not null default '{}'::jsonb,
  sort int not null default 0,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.training_paths (
  key text primary key,
  label text not null,
  role_hint text,
  mission_keys text[] not null default '{}'
);

create table if not exists public.training_assignments (
  staff_id uuid primary key,
  path_key text references public.training_paths(key),
  precompleted boolean not null default false,
  assigned_by uuid,
  assigned_at timestamptz not null default now()
);

create table if not exists public.training_attempts (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null,
  mission_key text not null references public.training_missions(key),
  world jsonb not null,
  final_state jsonb,
  action_log jsonb,
  score int,
  passed boolean,
  results jsonb,
  status text not null default 'open' check (status in ('open', 'graded')),
  started_at timestamptz not null default now(),
  submitted_at timestamptz
);

create index if not exists training_attempts_staff_mission_idx
  on public.training_attempts (staff_id, mission_key, started_at desc);

alter table public.training_missions enable row level security;
alter table public.training_paths enable row level security;
alter table public.training_assignments enable row level security;
alter table public.training_attempts enable row level security;

insert into public.training_missions (key, system, title, sort, config) values (
  'crm_reply_new_lead', 'crm', 'Reply to a new web lead', 10,
  $json${
    "prompt": "A new web lead just texted the club asking about price. Reply the way you would on a real shift.",
    "hints": [
      "Open the conversation so it is marked read.",
      "Use their first name.",
      "Price is easier to sell in person: invite them in for a tour or a Day One.",
      "End with a question so they reply."
    ],
    "seed": {
      "contacts": [{ "ref": "lead", "tags": ["web lead"] }],
      "conversations": [{
        "ref": "lead", "unread": true,
        "messages": [{ "dir": "in", "body": "Hi! How much is a membership at your gym?", "minutes_ago": 3 }]
      }]
    },
    "checks": [
      { "id": "sent", "type": "reply_sent", "ref": "lead", "weight": 30,
        "label": "Replied to the lead", "pass": "You replied while they were still interested.",
        "fail": "You never replied. A new lead goes cold fast." },
      { "id": "name", "type": "reply_uses_first_name", "ref": "lead", "weight": 15,
        "label": "Used their first name", "pass": "Using their name makes it personal.",
        "fail": "Use their first name. It shows a real person is texting." },
      { "id": "invite", "type": "reply_matches_any", "ref": "lead", "weight": 20,
        "words": ["tour", "come in", "stop by", "visit", "day one", "swing by"],
        "label": "Invited them in", "pass": "You invited them in.",
        "fail": "Invite them in. Price is easier to sell in person." },
      { "id": "question", "type": "reply_ends_with_question", "ref": "lead", "weight": 15,
        "label": "Ended with a question", "pass": "Ending with a question gets a reply.",
        "fail": "End with a question (like a time to come in) so they answer." },
      { "id": "length", "type": "reply_max_length", "ref": "lead", "max": 320, "weight": 10,
        "label": "Kept it short", "pass": "Short and easy to read.",
        "fail": "Keep it under 320 characters. Long texts get skipped." },
      { "id": "dash", "type": "no_em_dash", "ref": "lead", "weight": 5,
        "label": "Sounded human", "pass": "Reads like a person, not a template.",
        "fail": "Skip the long dashes. They read like a template." },
      { "id": "read", "type": "conversation_read", "ref": "lead", "weight": 5,
        "label": "Opened the conversation", "pass": "Conversation marked read.",
        "fail": "Open the conversation so the team knows it was handled." }
    ]
  }$json$::jsonb
) on conflict (key) do nothing;

notify pgrst, 'reload schema';

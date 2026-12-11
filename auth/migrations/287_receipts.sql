-- 287_receipts.sql
-- Receipt Logbook: a digital receipt folder. Staff snap a photo (or upload a
-- PDF) of every purchase receipt; Claude reads the vendor/date/time/amounts off
-- it; the submitter confirms the details and adds the business purpose.
-- Accounting (the 'receipts-accounting' permission) sees every receipt across
-- every club and person, marks them reviewed / reimbursed, and exports CSV.
--
-- Audit posture:
--   * The ORIGINAL image is the record. It lives in the private
--     'receipt-files' storage bucket, is never overwritten, and is fingerprinted
--     (sha256) at upload so the same file can't be logged twice.
--   * The typed fields are an index over the image, not a replacement for it.
--   * Submitted receipts are never deleted, only voided with a reason.
--   * Every change is written to receipt_events (who, when, what changed).
--
-- Idempotent: safe to re-run.

create table if not exists receipts (
  id                  uuid primary key default gen_random_uuid(),
  status              text not null default 'draft'
                        check (status in ('draft', 'submitted', 'reviewed', 'void')),
  location_slug       text,                 -- null = corporate / no club
  -- set null (not cascade) on staff delete: the receipt is a financial record
  -- and must outlive the person; submitted_by_name keeps who it was.
  submitted_by        uuid references staff(id) on delete set null,
  submitted_by_name   text,
  vendor              text,
  purchase_date       date,
  purchase_time       time,
  subtotal            numeric(12, 2),
  tax                 numeric(12, 2),
  tip                 numeric(12, 2),
  total               numeric(12, 2),
  category            text,
  payment_method      text check (payment_method is null or payment_method in
                        ('company_card', 'personal', 'cash', 'check', 'ach', 'other')),
  card_last4          text,
  business_purpose    text,
  notes               text,
  -- Paid out of pocket -> accounting owes the submitter.
  reimbursed_at       timestamptz,
  reimbursed_by       uuid references staff(id) on delete set null,
  reviewed_at         timestamptz,
  reviewed_by         uuid references staff(id) on delete set null,
  reviewed_by_name    text,
  void_reason         text,
  voided_at           timestamptz,
  voided_by           uuid references staff(id) on delete set null,
  -- What the AI read off the image, kept verbatim for the audit trail.
  extract_status      text check (extract_status is null or extract_status in ('pending', 'done', 'error')),
  extract_error       text,
  extracted           jsonb,
  submitted_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists idx_receipts_submitted_by on receipts(submitted_by, created_at desc);
create index if not exists idx_receipts_purchase_date on receipts(purchase_date desc);
create index if not exists idx_receipts_location on receipts(location_slug, purchase_date desc);
create index if not exists idx_receipts_status on receipts(status);

-- One row per page/photo of a receipt (long receipts can take two shots).
create table if not exists receipt_files (
  id            uuid primary key default gen_random_uuid(),
  receipt_id    uuid not null references receipts(id) on delete cascade,
  storage_path  text not null,
  file_name     text,
  content_type  text,
  size_bytes    integer,
  sha256        text not null,
  page_no       integer not null default 1,
  uploaded_by   uuid references staff(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists idx_receipt_files_receipt on receipt_files(receipt_id, page_no);
-- The same exact file can only ever be logged once.
create unique index if not exists uq_receipt_files_sha256 on receipt_files(sha256);

-- Append-only history.
create table if not exists receipt_events (
  id          uuid primary key default gen_random_uuid(),
  receipt_id  uuid not null references receipts(id) on delete cascade,
  actor_id    uuid references staff(id) on delete set null,
  actor_name  text,
  action      text not null,
  changes     jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists idx_receipt_events_receipt on receipt_events(receipt_id, created_at);

alter table receipts       enable row level security;
alter table receipt_files  enable row level security;
alter table receipt_events enable row level security;

-- Permissions (same recipe as 203 / 243 / 284).
--   receipts            = snap + log your own receipts. Lead and up by default.
--   receipts-accounting = see / review / export EVERY receipt. Admin by default;
--                         grant to bookkeepers per person in the overrides editor.
insert into permission_catalog (perm_key, label, category, min_tier) values
  ('receipts',            'Receipts',              'Tools', 'lead'),
  ('receipts-accounting', 'Receipts - Accounting', 'Tools', 'admin')
on conflict (perm_key) do nothing;

insert into role_tool_visibility (role, tool_key, visible)
select r.role, 'receipts', true
from (values ('lead'), ('manager'), ('marketing'), ('director'), ('corporate'), ('admin')) as r(role)
on conflict (role, tool_key) do nothing;

insert into role_tool_visibility (role, tool_key, visible)
values ('admin', 'receipts-accounting', true)
on conflict (role, tool_key) do nothing;

-- Annette Knoth (bookkeeping) gets the accounting view. Guarded so the
-- migration is a no-op on a database without that staff row.
insert into staff_permission_overrides (staff_id, perm_key, visible)
select s.id, k.perm_key, true
from staff s
cross join (values ('receipts'), ('receipts-accounting')) as k(perm_key)
where s.id = '10e2ba43-4233-434c-9c68-1cc28a473bc3'
on conflict (staff_id, perm_key) do update set visible = true;

-- WCS Staff app download page (portal.wcstrength.com/app).
--
-- staff_app_access: one row per staff member who used the page. On Android
-- they give the Google account in their Play Store; the portal adds it to the
-- Google Group the Play closed-testing track lets in.
--
-- staff_app_ios_codes: Apple redemption codes for the private (Custom) iPhone
-- app, uploaded by an admin from Apple Business. Each works once, so each is
-- handed to one person; 'void' marks a code given out and then replaced.
--
-- Settings (opt-in link, group, admin to act as) live in app_config under the
-- key 'staff_app_download'.

create table if not exists public.staff_app_access (
  staff_id uuid primary key references public.staff(id) on delete cascade,
  android_google_email text,
  android_added_at timestamptz,
  android_error text,
  updated_at timestamptz not null default now()
);

create table if not exists public.staff_app_ios_codes (
  code text primary key,
  url text not null,
  status text not null default 'available' check (status in ('available', 'assigned', 'void')),
  staff_id uuid references public.staff(id) on delete set null,
  assigned_at timestamptz,
  uploaded_by uuid references public.staff(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists staff_app_ios_codes_status_idx on public.staff_app_ios_codes (status);
create index if not exists staff_app_ios_codes_staff_idx on public.staff_app_ios_codes (staff_id);

-- Server-only tables: the API uses the service role; nothing reads them from
-- the browser.
alter table public.staff_app_access enable row level security;
alter table public.staff_app_ios_codes enable row level security;

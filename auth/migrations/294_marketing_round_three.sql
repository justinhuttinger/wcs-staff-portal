-- Marketing instance, round three.
--   * VIP leads (GoHighLevel "VIP Pipeline"), reported next to the lead channels
--   * saved email audiences ("segments") managed in Marketing Admin
--   * audience filters on GoHighLevel custom fields, matched by field name
--     because each club's location has its own field ids

-- ---------- VIP leads ----------
-- One row per VIP opportunity created in the range. Position 1+ is
-- "Pass Redeemed"; won means the guest joined.
create or replace function mkt_vip_rows(p_start date, p_end date)
returns table (lead_day date, club text, stage_position int, status text)
language sql stable
as $$
  select
    (o.created_at_ghl at time zone 'America/Los_Angeles')::date,
    l.slug::text,
    s.position::int,
    o.status::text
  from public.ghl_opportunities_v2 o
  join public.ghl_locations l on l.id = o.location_id
  join public.ghl_pipelines p on p.id = o.pipeline_id
  join public.ghl_pipeline_stages s on s.id = o.stage_id
  where p.name = 'VIP Pipeline'
    and o.created_at_ghl >= p_start and o.created_at_ghl < (p_end + 1)
  order by o.id
$$;

-- ---------- Saved audiences ----------
create table if not exists mkt_email_segments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  -- same shape as mkt_email_sends.audience:
  -- { clubs[], tags_any[], tags_none[], created_after, fields: [{ name, op, value }] }
  audience jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table mkt_email_segments enable row level security;

alter table mkt_email_sends add column if not exists segment_id uuid references mkt_email_segments(id) on delete set null;

-- Custom fields in use, for the filter picker.
create or replace function mkt_custom_field_names(p_clubs text[] default null)
returns table (name text, data_type text, clubs bigint)
language sql stable
as $$
  select d.name, min(d.data_type), count(distinct d.location_id)
  from public.ghl_custom_field_defs d
  join public.ghl_locations l on l.id = d.location_id
  where (p_clubs is null or l.slug = any(p_clubs))
    and d.data_type not in ('SIGNATURE', 'FILE_UPLOAD')
  group by d.name
  order by d.name
$$;

-- Does a value pass one custom-field condition? Text compare, case-insensitive.
-- ops: is, is_not, contains, set, not_set.
create or replace function mkt_cond_ok(p_val text, p_cond jsonb)
returns boolean
language sql immutable
as $$
  select case p_cond ->> 'op'
    when 'set' then coalesce(p_val, '') <> ''
    when 'not_set' then coalesce(p_val, '') = ''
    when 'is_not' then coalesce(p_val, '') <> lower(trim(coalesce(p_cond ->> 'value', '')))
    when 'contains' then coalesce(p_val, '') like '%' || lower(trim(coalesce(p_cond ->> 'value', ''))) || '%'
    else coalesce(p_val, '') = lower(trim(coalesce(p_cond ->> 'value', '')))
  end
$$;
drop function if exists mkt_field_match(text, jsonb, jsonb);

drop function if exists mkt_email_audience(text[], text[], text[], date);
drop function if exists mkt_email_audience(text[], text[], text[], date, jsonb);
-- p_fields: [{ name, op, value }]. Field ids differ per club, and a club can
-- hold two fields with the same name (member_status / memberstatus), so the
-- ids are looked up once into { location_id: [[ids of cond 1], ...] } and the
-- first id with a value wins.
create or replace function mkt_email_audience(
  p_clubs text[], p_tags_any text[] default null, p_tags_none text[] default null,
  p_created_after date default null, p_fields jsonb default null
)
returns table (location_slug text, contact_id text, email text, first_name text)
language plpgsql stable
as $$
declare
  v_conds jsonb := case when jsonb_typeof(p_fields) = 'array' then p_fields else '[]'::jsonb end;
  v_n int := jsonb_array_length(v_conds);
  v_map jsonb := '{}'::jsonb;
begin
  if v_n > 0 then
    select coalesce(jsonb_object_agg(loc, ids), '{}'::jsonb) into v_map
    from (
      select l.id as loc,
        (select jsonb_agg(coalesce((select jsonb_agg(d.id) from public.ghl_custom_field_defs d
                                    where d.location_id = l.id and d.name = k.f ->> 'name'), '[]'::jsonb) order by k.ord)
           from jsonb_array_elements(v_conds) with ordinality as k(f, ord)) as ids
      from public.ghl_locations l where l.slug = any(p_clubs)
    ) m;
  end if;

  return query
  select distinct on (lower(trim(c.email)))
    l.slug::text, c.id, lower(trim(c.email)), c.first_name
  from public.ghl_contacts_v2 c
  join public.ghl_locations l on l.id = c.location_id
  where l.slug = any(p_clubs)
    and coalesce(c.dnd, false) = false
    and c.email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    and (p_tags_any is null or cardinality(p_tags_any) = 0
         or exists (select 1 from unnest(coalesce(c.tags, '{}'::text[])) t where lower(t) = any(p_tags_any)))
    and (p_tags_none is null or cardinality(p_tags_none) = 0
         or not exists (select 1 from unnest(coalesce(c.tags, '{}'::text[])) t where lower(t) = any(p_tags_none)))
    and (p_created_after is null or c.created_at_ghl >= p_created_after)
    and (v_n = 0 or not exists (
      select 1 from generate_series(0, v_n - 1) i
      where not public.mkt_cond_ok(
        (select lower(trim(c.custom_fields ->> x)) from jsonb_array_elements_text(v_map -> c.location_id -> i) x
          where coalesce(trim(c.custom_fields ->> x), '') <> '' limit 1),
        v_conds -> i)))
    and not exists (
      select 1 from public.mkt_email_recipients r
      where r.unsubscribed_at is not null and r.email = lower(trim(c.email)))
  order by lower(trim(c.email)), c.updated_at_ghl desc nulls last;
end
$$;

-- Count + per-club split + a few examples in one pass (the audience picker).
create or replace function mkt_email_audience_preview(
  p_clubs text[], p_tags_any text[] default null, p_tags_none text[] default null,
  p_created_after date default null, p_fields jsonb default null
)
returns jsonb
language sql stable
as $$
  with a as (select * from public.mkt_email_audience(p_clubs, p_tags_any, p_tags_none, p_created_after, p_fields))
  select jsonb_build_object(
    'count', (select count(*) from a),
    'byClub', coalesce((select jsonb_object_agg(location_slug, n) from (select location_slug, count(*) n from a group by 1) g), '{}'::jsonb),
    'sample', coalesce((select jsonb_agg(jsonb_build_object('email', email, 'first_name', first_name, 'club', location_slug))
                        from (select * from a limit 8) s), '[]'::jsonb))
$$;

-- Replace a send's queued recipients with its audience, server-side, in one
-- statement. Returns how many recipients the send now has.
create or replace function mkt_email_build(
  p_send uuid, p_clubs text[], p_tags_any text[] default null, p_tags_none text[] default null,
  p_created_after date default null, p_fields jsonb default null
)
returns integer
language plpgsql
as $$
declare n int;
begin
  delete from public.mkt_email_recipients where send_id = p_send and status = 'queued';
  insert into public.mkt_email_recipients (send_id, location_slug, contact_id, email, first_name)
  select p_send, a.location_slug, a.contact_id, a.email, a.first_name
  from public.mkt_email_audience(p_clubs, p_tags_any, p_tags_none, p_created_after, p_fields) a
  on conflict (send_id, email) do nothing;
  select count(*) into n from public.mkt_email_recipients where send_id = p_send;
  return n;
end
$$;

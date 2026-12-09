-- 283_ghl_objects_pos_sales.sql
--
-- GHL object mirror (279), object 5: POS Sale.
-- abc_revenue_transactions (Arcus SFTP import) -> custom_objects.abc_sale,
-- one record per register line item in the last 180 days, then a rolling
-- 180-day window (retain_until): older records are deleted from GHL nightly.
--
-- A POS sale = a row with a catalog item and no billing type (billing types
-- are agreement billing: Open End, Installment, ...), minus dues, fee and
-- refund profit centers, and New Membership Sales (join-day dues and fees). Drinks, snacks, supplements, merch, guest passes,
-- day passes, PT/training sessions, childcare, swim lessons stay in.
-- Only sales to a known member are mirrored; walk-up cash sales have nobody
-- to attach to. The Arcus file's "member number" is the agreement number,
-- zero-padded at some clubs, and its club number is zero-padded too, so both
-- sides are compared with leading zeros stripped. Family agreements share a
-- number: the member whose name matches the buyer wins, else the primary
-- (earliest since date).
-- Rebuilt hourly at :55.

create or replace function public.ghl_objects_build_pos_sales(p_since date default current_date - 180)
returns integer
language plpgsql
as $$
declare n integer;
begin
  with x as (
    select x.*, ltrim(x.club_number, '0') as club_key, ltrim(x.member_number, '0') as agr_key
      from public.abc_revenue_transactions x
     where x.payment_date >= p_since
       and x.billing_type is null
       and nullif(btrim(x.catalog_item), '') is not null
       and nullif(btrim(x.member_number), '') is not null
       and x.profit_center !~* '(dues|late|service fee|unapplied|annualfee|freezefee|refund|enrollment|cancel|new membership)'
  ),
  mem as (
    select ltrim(m.club_number, '0') as club_key, ltrim(m.agreement_number, '0') as agr_key,
           m.club_number, m.member_id, m.email, m.mobile_phone, m.primary_phone,
           lower(btrim(m.first_name)) as fn, lower(btrim(m.last_name)) as ln, m.since_date
      from public.abc_members m
     where (ltrim(m.club_number, '0'), ltrim(m.agreement_number, '0')) in (select club_key, agr_key from x)
  ),
  t as (
    select distinct on (x.id) x.*, c.slug, c.ghl_location_id,
           lower(nullif(btrim(m.email), '')) as em,
           public.ghl_phone(coalesce(nullif(btrim(m.mobile_phone), ''), m.primary_phone)) as ph,
           m.member_id as abc_member_id
      from x
      join mem m on m.club_key = x.club_key and m.agr_key = x.agr_key
      join public.clubs c on c.club_number = m.club_number
     order by x.id,
              (m.fn = lower(btrim(x.member_first_name)) and m.ln = lower(btrim(x.member_last_name))) desc,
              m.since_date nulls last, m.member_id
  ),
  by_email as (
    select distinct on (g.location_id, lower(g.email)) g.location_id, lower(g.email) as em, g.id
      from public.ghl_contacts_v2 g
     where g.email is not null and g.location_id in (select ghl_location_id from t)
     order by g.location_id, lower(g.email), g.created_at_ghl
  ),
  by_phone as (
    select distinct on (g.location_id, g.phone) g.location_id, g.phone, g.id
      from public.ghl_contacts_v2 g
     where g.phone is not null and g.location_id in (select ghl_location_id from t)
     order by g.location_id, g.phone, g.created_at_ghl
  ),
  rows_ as (
    select
      'custom_objects.abc_sale' as object_key,
      t.id::text as source_id,
      t.slug as location_slug,
      coalesce(e.id, p.id) as ghl_contact_id,
      t.em as email,
      t.ph as phone,
      t.payment_date::timestamp at time zone 'America/Los_Angeles' as occurred_at,
      (t.payment_date + 180)::timestamp at time zone 'America/Los_Angeles' as retain_until,
      jsonb_strip_nulls(jsonb_build_object(
        'dealname', btrim(t.catalog_item) || ' - '
                    || coalesce(nullif(btrim(concat_ws(' ', btrim(t.member_first_name), btrim(t.member_last_name))), ''), 'Member')
                    || ' - ' || to_char(t.payment_date, 'Mon FMDD, YYYY'),
        'abc_deal_type', 'sale',
        'abc_guid', t.id::text,
        'memberid', t.abc_member_id,
        'name', btrim(t.catalog_item),
        'catalog', btrim(t.catalog_item),
        'profit_center', nullif(btrim(t.profit_center), ''),
        'payment_type', coalesce(nullif(btrim(t.payment_type), ''), nullif(btrim(t.payment_code_desc), '')),
        'receipt_number', nullif(btrim(t.receipt_number), ''),
        'transaction_id', t.id::text,
        'transaction_timestamp', to_char(t.payment_date, 'YYYY-MM-DD'),
        'subtotal', coalesce(t.total_amount, t.payment_amount),
        'unit_price', t.payment_amount,
        'quantity', 1,
        'sale', public.ghl_yes_no(coalesce(t.total_amount, t.payment_amount, 0) >= 0),
        'return', public.ghl_yes_no(coalesce(t.total_amount, t.payment_amount, 0) < 0),
        'clubid', t.club_key
      )) as properties
    from t
    left join by_email e on e.location_id = t.ghl_location_id and e.em = t.em
    left join by_phone p on p.location_id = t.ghl_location_id and p.phone = t.ph
  )
  insert into public.ghl_object_records as r
    (object_key, source_id, location_slug, ghl_contact_id, email, phone, occurred_at, retain_until, properties)
  select * from rows_
  on conflict (object_key, source_id) do update set
    location_slug = excluded.location_slug,
    ghl_contact_id = coalesce(excluded.ghl_contact_id, r.ghl_contact_id),
    email = excluded.email,
    phone = excluded.phone,
    occurred_at = excluded.occurred_at,
    retain_until = excluded.retain_until,
    properties = excluded.properties,
    updated_at = now(),
    ghl_sync_attempts = 0,
    ghl_sync_error = null
  where r.properties is distinct from excluded.properties
     or r.location_slug is distinct from excluded.location_slug
     or (excluded.ghl_contact_id is not null and r.ghl_contact_id is distinct from excluded.ghl_contact_id);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.ghl_objects_build_pos_sales(date) from public, anon, authenticated;

select public.ghl_objects_build_pos_sales();

select cron.schedule('ghl-objects-pos-sales', '55 * * * *', $$select public.ghl_objects_build_pos_sales()$$);

notify pgrst, 'reload schema';

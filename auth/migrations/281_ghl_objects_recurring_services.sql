-- 281_ghl_objects_recurring_services.sql
--
-- GHL object mirror (279), object 3: Recurring Service.
-- abc_pt_services -> custom_objects.abc_recurring_service, one record per
-- recurring service (PT packages and plans).
--
-- Who: active services, plus any sold or ended in the last 180 days.
-- Contact: the member's email/phone from abc_members, matched in the club's
-- GHL location (email first, then phone), same as Agreements (280).
-- Rebuilt hourly at :35.

create or replace function public.ghl_objects_build_recurring_services()
returns integer
language plpgsql
as $$
declare n integer;
begin
  with s as (
    select rs.*, c.slug, c.ghl_location_id,
           lower(nullif(btrim(m.email), '')) as em,
           public.ghl_phone(coalesce(nullif(btrim(m.mobile_phone), ''), m.primary_phone)) as ph,
           m.first_name as m_first, m.last_name as m_last
      from public.abc_pt_services rs
      join public.clubs c on c.club_number = rs.club_number
      left join public.abc_members m on m.club_number = rs.club_number and m.member_id = rs.member_id
     where rs.status ilike 'active' or coalesce(rs.inactive_date, rs.sale_date) >= current_date - 180
  ),
  by_email as (
    select distinct on (g.location_id, lower(g.email)) g.location_id, lower(g.email) as em, g.id
      from public.ghl_contacts_v2 g
     where g.email is not null and g.location_id in (select ghl_location_id from s)
     order by g.location_id, lower(g.email), g.created_at_ghl
  ),
  by_phone as (
    select distinct on (g.location_id, g.phone) g.location_id, g.phone, g.id
      from public.ghl_contacts_v2 g
     where g.phone is not null and g.location_id in (select ghl_location_id from s)
     order by g.location_id, g.phone, g.created_at_ghl
  ),
  rows_ as (
    select
      'custom_objects.abc_recurring_service' as object_key,
      s.club_number || ':' || s.recurring_service_id as source_id,
      s.slug as location_slug,
      coalesce(e.id, p.id) as ghl_contact_id,
      s.em as email,
      s.ph as phone,
      coalesce(s.sale_date, s.first_billing_date)::timestamp at time zone 'America/Los_Angeles' as occurred_at,
      jsonb_strip_nulls(jsonb_build_object(
        'dealname', coalesce(nullif(btrim(s.service_item), ''), 'Recurring Service') || ' - '
                    || coalesce(nullif(btrim(s.member_name), ''), nullif(btrim(concat_ws(' ', s.m_first, s.m_last)), ''), 'Member')
                    || coalesce(' - ' || to_char(s.sale_date, 'Mon FMDD, YYYY'), ''),
        'abc_deal_type', 'recurring_service',
        'abc_guid', s.recurring_service_id,
        'memberid', s.member_id,
        'memberfirstname', nullif(btrim(s.m_first), ''),
        'memberlastname', nullif(btrim(s.m_last), ''),
        'agreementnumber', nullif(btrim(s.agreement_number), ''),
        'serviceitem', nullif(btrim(s.service_item), ''),
        'recurringservicestatus', public.ghl_slug(s.status),
        'recurringservicesubstatus', nullif(btrim(s.sub_status), ''),
        'recurringtypedesc', public.ghl_slug(s.recurring_type_desc),
        'saledate', to_char(s.sale_date, 'YYYY-MM-DD'),
        'firstbillingdate', to_char(s.first_billing_date, 'YYYY-MM-DD'),
        'nextbillingdate', to_char(s.next_billing_date, 'YYYY-MM-DD'),
        'inactivedate', to_char(s.inactive_date, 'YYYY-MM-DD'),
        'deactivatereason', nullif(btrim(s.deactivate_reason), ''),
        'invoicetotal', s.invoice_total,
        'amount', s.invoice_total,
        'unitprice', s.unit_price,
        'numberbilled', s.number_billed,
        'totalperiods', s.total_periods::text,
        'frequency', nullif(btrim(s.frequency), ''),
        'salespersonid', nullif(btrim(s.sales_person_id), ''),
        'salespersonfirstname', nullif(split_part(btrim(s.sales_person_name), ' ', 1), ''),
        'salespersonlastname', nullif(btrim(substr(btrim(s.sales_person_name), length(split_part(btrim(s.sales_person_name), ' ', 1)) + 1)), ''),
        'serviceemployeeid', nullif(btrim(s.trainer_id), ''),
        'serviceemployeefirstname', nullif(split_part(btrim(s.trainer_name), ' ', 1), ''),
        'serviceemployeelastname', nullif(btrim(substr(btrim(s.trainer_name), length(split_part(btrim(s.trainer_name), ' ', 1)) + 1)), ''),
        'campaignname', nullif(btrim(s.campaign_name), ''),
        'purchasedclub', nullif(btrim(s.purchased_club), ''),
        'clubid', s.club_number
      )) as properties
    from s
    left join by_email e on e.location_id = s.ghl_location_id and e.em = s.em
    left join by_phone p on p.location_id = s.ghl_location_id and p.phone = s.ph
  )
  insert into public.ghl_object_records as r
    (object_key, source_id, location_slug, ghl_contact_id, email, phone, occurred_at, properties)
  select * from rows_
  on conflict (object_key, source_id) do update set
    location_slug = excluded.location_slug,
    ghl_contact_id = coalesce(excluded.ghl_contact_id, r.ghl_contact_id),
    email = excluded.email,
    phone = excluded.phone,
    occurred_at = excluded.occurred_at,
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

revoke execute on function public.ghl_objects_build_recurring_services() from public, anon, authenticated;

select public.ghl_objects_build_recurring_services();

select cron.schedule('ghl-objects-recurring-services', '35 * * * *', $$select public.ghl_objects_build_recurring_services()$$);

notify pgrst, 'reload schema';

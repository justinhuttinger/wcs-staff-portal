-- 280_ghl_objects_agreements.sql
--
-- GHL object mirror (279), object 2: Agreement.
-- abc_members -> custom_objects.abc_agreement, one record per member per club.
--
-- Who: everyone active today, plus anyone whose status changed in the last
-- 180 days (cancels, expirations), matching the 6-month window. A member
-- who drops out of that set keeps their GHL record; it just stops updating.
--
-- Contact: matched here in one pass (club's GHL location, email first, then
-- phone, earliest contact), so ghl-sync doesn't do 30k one-by-one lookups.
-- Members with no match are left to ghl-sync's own matcher, then give up
-- after 7 days.
--
-- Agreement Number (abc_guid) is the FULL number: home club + agreement
-- number, no hyphen, e.g. 7655 + 24464 -> 765524464 (as on the samples).
-- Rebuilt hourly at :25, after the ABC member sync has had a chance to run.

-- ABC keeps some timestamps as text; take the date part when it looks like one.
create or replace function public.ghl_date_text(p text) returns text
language sql immutable as $$
  select case when p ~ '^\d{4}-\d{2}-\d{2}' then left(p, 10) end
$$;

create or replace function public.ghl_objects_build_agreements()
returns integer
language plpgsql
as $$
declare n integer;
begin
  with m as (
    select m.*, c.slug, c.ghl_location_id,
           lower(nullif(btrim(m.email), '')) as em,
           public.ghl_phone(coalesce(nullif(btrim(m.mobile_phone), ''), m.primary_phone)) as ph,
           coalesce(nullif(btrim(m.home_club), ''), m.club_number) || replace(m.agreement_number, '-', '') as full_agreement
      from public.abc_members m
      join public.clubs c on c.club_number = m.club_number
     where coalesce(m.is_non_member, false) = false
       and (m.is_active or m.member_status_date >= current_date - 180)
  ),
  by_email as (
    select distinct on (g.location_id, lower(g.email)) g.location_id, lower(g.email) as em, g.id
      from public.ghl_contacts_v2 g
     where g.email is not null and g.location_id in (select ghl_location_id from m)
     order by g.location_id, lower(g.email), g.created_at_ghl
  ),
  by_phone as (
    select distinct on (g.location_id, g.phone) g.location_id, g.phone, g.id
      from public.ghl_contacts_v2 g
     where g.phone is not null and g.location_id in (select ghl_location_id from m)
     order by g.location_id, g.phone, g.created_at_ghl
  ),
  rows_ as (
    select
      'custom_objects.abc_agreement' as object_key,
      m.club_number || ':' || m.member_id as source_id,
      m.slug as location_slug,
      coalesce(e.id, p.id) as ghl_contact_id,
      m.em as email,
      m.ph as phone,
      coalesce(m.sign_date, m.since_date)::timestamp at time zone 'America/Los_Angeles' as occurred_at,
      jsonb_strip_nulls(jsonb_build_object(
        'dealname', coalesce(nullif(btrim(m.membership_type), ''), 'Agreement') || ' #' || m.full_agreement
                    || ' - ' || coalesce(nullif(btrim(concat_ws(' ', btrim(m.first_name), btrim(m.last_name))), ''), 'Member'),
        'abc_deal_type', 'agreement',
        'abc_guid', m.full_agreement,
        'agreementnumber', m.agreement_number,
        'memberid', m.member_id,
        'firstname', nullif(btrim(m.first_name), ''),
        'lastname', nullif(btrim(m.last_name), ''),
        'email', nullif(btrim(m.email), ''),
        'primaryphone', public.ghl_phone(m.primary_phone),
        'mobilephone', public.ghl_phone(m.mobile_phone),
        'gender', nullif(btrim(m.gender), ''),
        'dateofbirth', to_char(m.birth_date, 'YYYY-MM-DD'),
        'barcode', nullif(btrim(m.barcode), ''),
        'homeclub', nullif(btrim(m.home_club), ''),
        'clubid', m.club_number,
        'isactive', public.ghl_yes_no(m.is_active),
        'memberstatus', nullif(btrim(m.member_status), ''),
        'memberstatusdate', to_char(m.member_status_date, 'YYYY-MM-DD'),
        'joinstatus', public.ghl_slug(m.join_status),
        'membershiptype', nullif(btrim(m.membership_type), ''),
        'membershiptypeabc', nullif(btrim(m.membership_type_abc_code), ''),
        'paymentplan', nullif(btrim(m.payment_plan), ''),
        'paymentfrequency', nullif(btrim(m.payment_frequency), ''),
        'agreementterm', nullif(btrim(m.agreement_term), ''),
        'agreementpaymentmethod', nullif(btrim(m.agreement_payment_method), ''),
        'agreemententrysource', nullif(btrim(m.agreement_entry_source), ''),
        'salespersonname', nullif(btrim(m.sales_person_name), ''),
        'referringmember', nullif(btrim(m.referring_member_name), ''),
        'referringmemberhomeclub', nullif(btrim(m.referring_member_home_club), '')
      ) || jsonb_build_object(  -- split: jsonb_build_object takes at most 100 arguments
        'sincedate', to_char(m.since_date, 'YYYY-MM-DD'),
        'begindate', to_char(m.begin_date, 'YYYY-MM-DD'),
        'abcsigndate', to_char(m.sign_date, 'YYYY-MM-DD'),
        'expirationdate', to_char(m.expiration_date, 'YYYY-MM-DD'),
        'nextbillingdate', to_char(m.next_billing_date, 'YYYY-MM-DD'),
        'lastrenewaldate', to_char(m.renewal_date, 'YYYY-MM-DD'),
        'firstcheckin', public.ghl_date_text(m.first_check_in_timestamp),
        'lastcheckin', public.ghl_date_text(m.last_check_in_timestamp),
        'createdtimestamp', public.ghl_date_text(m.create_timestamp),
        'lastmodifiedtimestamp', public.ghl_date_text(m.last_modified_timestamp),
        'totalcheckincount', m.total_check_in_count,
        'downpayment', m.down_payment,
        'nextdueamount', m.next_due_amount,
        'ispastdue', public.ghl_yes_no(m.is_past_due),
        'pastduebalance', m.past_due_balance,
        'totalpastdue', m.total_past_due_balance,
        'latefeeamount', m.late_fee_amount,
        'addressline1', nullif(btrim(m.address_line1), ''),
        'addressline2', nullif(btrim(m.address_line2), ''),
        'city', nullif(btrim(m.city), ''),
        'state', nullif(btrim(m.state), ''),
        'postalcode', nullif(btrim(m.postal_code), '')
      )) as properties
    from m
    left join by_email e on e.location_id = m.ghl_location_id and e.em = m.em
    left join by_phone p on p.location_id = m.ghl_location_id and p.phone = m.ph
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

revoke execute on function public.ghl_objects_build_agreements() from public, anon, authenticated;

select public.ghl_objects_build_agreements();

select cron.schedule('ghl-objects-agreements', '25 * * * *', $$select public.ghl_objects_build_agreements()$$);

notify pgrst, 'reload schema';

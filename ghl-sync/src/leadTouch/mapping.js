// Lead Touch mapping. No I/O here, so it can be tested on its own.
//
//   submissionToTouch()     GHL /forms/submissions item  -> lead_touches row
//   contactToWebsiteTouch() ghl_contacts_v2 row           -> lead_touches row
//   touchToGhlProperties()  lead_touches row               -> GHL custom_objects.lead_touch properties

const TZ = 'America/Los_Angeles';

const SOURCE_LABELS = {
  walk_in: 'Walk-In',
  facebook_lead_ad: 'Facebook Lead Ad',
  website_form: 'Website Form',
  quiz: 'Quiz',
  phone_call: 'Phone Call',
  referral: 'Referral',
  online_join: 'Online Join',
  instagram_dm: 'Instagram DM',
  abandoned_cart: 'Abandoned Cart',
  other: 'Other',
};

const blank = v => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const clean = v => (blank(v) ? null : String(v).trim());

// Pages existing members use (manage / cancel their membership). A form there
// is a member, not a lead, so it is never a Lead Touch.
const MEMBER_HOSTS = /^(memberservices|cancel)\./i;
function isMemberPage(url) {
  if (blank(url)) return false;
  try { return MEMBER_HOSTS.test(new URL(url).hostname); } catch { return false; }
}

function urlParam(url, key) {
  if (blank(url)) return null;
  try { return clean(new URL(url).searchParams.get(key)); } catch { return null; }
}

/**
 * One GHL form submission -> a touch, or null when it isn't a lead touch.
 * Calendar booking forms (Day One booking etc.) are bookings, not interest.
 */
function submissionToTouch(sub, locationSlug, formNames = {}) {
  if (!sub || !sub.id || !sub.createdAt) return null;
  const o = sub.others || {};
  if (o.internalSource?.type === 'calendars') return null;

  const isFacebook = String(sub.formId || '').startsWith('fb-') || o.productType === 'facebook';
  const a = o.lastAttributionSource || {};
  const u = o.eventData?.url_params || {};
  const pageUrl = clean(o.eventData?.page?.url || o.eventData?.documentURL);
  if (isMemberPage(pageUrl)) return null;
  const pick = (...vals) => { for (const v of vals) if (!blank(v)) return String(v).trim(); return null; };

  return {
    source_record_id: `ghl_submission:${sub.id}`,
    source_system: 'ghl_form_submission',
    source_type: isFacebook ? 'facebook_lead_ad' : 'website_form',
    occurred_at: new Date(sub.createdAt).toISOString(),
    location_slug: locationSlug,
    ghl_contact_id: clean(sub.contactId),
    contact_name: clean(sub.name) || clean([o.firstName || o.first_name, o.lastName || o.last_name].filter(Boolean).join(' ')),
    email: clean(sub.email || o.email),
    phone: clean(o.phone),
    form_name: isFacebook ? pick(o.facebookFormName, a.formName) : pick(formNames[sub.formId], o.formName),
    form_id: isFacebook ? pick(o.facebookFormId, a.formId) : clean(sub.formId),
    page_url: pageUrl,
    referrer: pick(a.referrer, o.eventData?.referrer),
    session_source: pick(a.sessionSource, o.eventData?.source),
    utm_source: pick(a.utmSource, u.utm_source, urlParam(pageUrl, 'utm_source')),
    utm_medium: pick(a.utmMedium, u.utm_medium, urlParam(pageUrl, 'utm_medium')),
    utm_campaign: pick(a.utm_campaign, a.campaign, u.utm_campaign, urlParam(pageUrl, 'utm_campaign')),
    utm_content: pick(a.utmContent, u.utm_content, urlParam(pageUrl, 'utm_content')),
    utm_term: pick(a.utmKeyword, u.utm_term, urlParam(pageUrl, 'utm_term')),
    campaign_id: pick(a.campaignId, u.campaign_id),
    ad_set_id: pick(a.adSetId, u.adset_id),
    ad_id: pick(a.adId, u.ad_id),
    facebook_lead_id: clean(o.facebookLeadId),
    gclid: pick(a.gclid, u.gclid, urlParam(pageUrl, 'gclid')),
    fbclid: pick(a.fbclid, u.fbclid, urlParam(pageUrl, 'fbclid')),
    raw: { formId: sub.formId, attribution: a, url_params: u },
  };
}

/**
 * A contact the website's GHL external tracker created ("External Form"),
 * as a first website touch at the moment the contact was made.
 */
function contactToWebsiteTouch(c, locationSlug) {
  const a = c?.attribution_source;
  if (!c?.id || !c.created_at_ghl || !a || a.medium !== 'External Form') return null;
  const url = clean(a.url);
  if (isMemberPage(url)) return null;
  return {
    source_record_id: `ghl_contact_first:${c.id}`,
    source_system: 'ghl_contact_attribution',
    source_type: 'website_form',
    occurred_at: new Date(c.created_at_ghl).toISOString(),
    location_slug: locationSlug,
    ghl_contact_id: c.id,
    contact_name: clean(c.full_name) || clean([c.first_name, c.last_name].filter(Boolean).join(' ')),
    email: clean(c.email),
    phone: clean(c.phone),
    form_name: clean(a.mediumId),
    page_url: url,
    referrer: clean(a.referrer),
    session_source: clean(a.sessionSource),
    utm_source: clean(a.utmSource) || urlParam(url, 'utm_source'),
    utm_medium: clean(a.utmMedium) || urlParam(url, 'utm_medium'),
    utm_campaign: clean(a.campaign) || urlParam(url, 'utm_campaign'),
    utm_content: clean(a.utmContent) || urlParam(url, 'utm_content'),
    utm_term: clean(a.utmKeyword) || urlParam(url, 'utm_term'),
    gclid: clean(a.gclid) || urlParam(url, 'gclid'),
    fbclid: clean(a.fbclid) || urlParam(url, 'fbclid'),
    raw: { attribution: a },
  };
}

const ptDate = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ });
const ptTime = iso => new Date(iso).toLocaleString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const ptStamp = iso => new Date(iso).toLocaleString('en-US', {
  timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
});
const yesNo = b => (b === true ? 'yes' : b === false ? 'no' : undefined);
const titleCase = slug => String(slug || '').replace(/(^|[-_ ])(\w)/g, (_, s, ch) => (s ? ' ' : '') + ch.toUpperCase());

function recordName(t) {
  const label = SOURCE_LABELS[t.source_type] || 'Lead Touch';
  const detail = t.source_type === 'facebook_lead_ad' ? (t.utm_campaign || t.form_name) : t.form_name;
  return [label, detail, ptStamp(t.occurred_at)].filter(v => !blank(v)).join(' - ');
}

/** lead_touches row -> GHL record properties (field keys from the object setup). */
function touchToGhlProperties(t) {
  const props = {
    dealname: recordName(t),
    source_type: t.source_type,
    touch_date: ptDate(t.occurred_at),
    touch_time: ptTime(t.occurred_at),
    club: titleCase(t.location_slug),
    form_name: t.form_name,
    form_id: t.form_id,
    page_url: t.page_url,
    referrer: t.referrer,
    session_source: t.session_source,
    utm_source: t.utm_source,
    utm_medium: t.utm_medium,
    utm_campaign: t.utm_campaign,
    utm_content: t.utm_content,
    utm_term: t.utm_term,
    campaign_id: t.campaign_id,
    ad_set_id: t.ad_set_id,
    ad_id: t.ad_id,
    facebook_lead_id: t.facebook_lead_id,
    gclid: t.gclid,
    fbclid: t.fbclid,
    offer: t.offer,
    staff_name: t.staff_name,
    tour_status: t.tour_status,
    tour_outcome: t.tour_outcome,
    pass_days: t.pass_days ?? undefined,
    member_status_at_touch: t.member_status_at_touch,
    first_touch: yesNo(t.first_touch),
    converted: yesNo(t.converted),
    days_to_join: t.days_to_join ?? undefined,
    abc_member_guid: t.abc_member_id,
    source_system: t.source_system,
    source_record_id: t.source_record_id,
  };
  for (const k of Object.keys(props)) if (blank(props[k])) delete props[k];
  return props;
}

module.exports = { submissionToTouch, contactToWebsiteTouch, touchToGhlProperties, recordName, SOURCE_LABELS };

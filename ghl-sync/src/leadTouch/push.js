// Lead Touch -> GHL. Mirrors lead_touches rows into each club's
// custom_objects.lead_touch and links every record to its contact.
//
// Work list: v_lead_touches_to_push (never pushed, or the touch changed since).
// A touch with no GHL contact yet (walk-ins and website relays carry only an
// email) is matched to ghl_contacts_v2 by email, then phone, in the same club.
// It waits for the contact to appear; after NO_CONTACT_GIVE_UP_DAYS it stops trying.

const axios = require('axios');
const supabase = require('../db/supabase');
const LOCATIONS = require('../config/locations');
const { touchToGhlProperties } = require('./mapping');

const BASE_URL = process.env.GHL_BASE_URL || 'https://services.leadconnectorhq.com';
const OBJECT_KEY = 'custom_objects.lead_touch';
const RATE_LIMIT_MS = 150;
const MAX_ATTEMPTS = 5;
const NO_CONTACT_GIVE_UP_DAYS = 7;

const sleep = ms => new Promise(r => setTimeout(r, ms));

function ghl(loc) {
  return async (method, path, data, params) => {
    const res = await axios({
      method, url: `${BASE_URL}${path}`, data, params,
      headers: { Authorization: `Bearer ${loc.apiKey}`, Version: '2021-07-28', 'Content-Type': 'application/json', Accept: 'application/json' },
      timeout: 30000,
      validateStatus: () => true,
    });
    await sleep(RATE_LIMIT_MS);
    return res;
  };
}
const errText = res => `${res.status} ${JSON.stringify(res.data).slice(0, 300)}`;

const associationCache = new Map();
async function associationFor(loc, api) {
  if (associationCache.has(loc.id)) return associationCache.get(loc.id);
  const res = await api('GET', '/associations/', null, { locationId: loc.id, limit: 100 });
  if (res.status >= 300) throw new Error(`association list failed: ${errText(res)}`);
  const a = (res.data.associations || []).find(x => [x.firstObjectKey, x.secondObjectKey].includes(OBJECT_KEY));
  if (!a) throw new Error(`no ${OBJECT_KEY} <-> contact association in ${loc.name}`);
  associationCache.set(loc.id, a);
  return a;
}

async function resolveContact(loc, t) {
  if (t.ghl_contact_id) return t.ghl_contact_id;
  const email = t.email?.trim().toLowerCase();
  if (email) {
    const { data } = await supabase.from('ghl_contacts_v2').select('id')
      .eq('location_id', loc.id).ilike('email', email.replace(/[\\%_]/g, c => `\\${c}`)).order('created_at_ghl', { ascending: true }).limit(1);
    if (data?.[0]) return data[0].id;
  }
  const digits = (t.phone || '').replace(/\D/g, '').slice(-10);
  if (digits.length === 10) {
    const { data } = await supabase.from('ghl_contacts_v2').select('id')
      .eq('location_id', loc.id).eq('phone', `+1${digits}`).order('created_at_ghl', { ascending: true }).limit(1);
    if (data?.[0]) return data[0].id;
  }
  return null;
}

async function mark(id, patch) {
  const { error } = await supabase.from('lead_touches').update(patch).eq('id', id);
  if (error) console.error(`[leadTouch] bookkeeping update failed for ${id}: ${error.message}`);
}

async function pushOne(loc, api, t) {
  const contactId = await resolveContact(loc, t);
  if (!contactId) {
    const ageDays = (Date.now() - new Date(t.created_at).getTime()) / 864e5;
    if (ageDays > NO_CONTACT_GIVE_UP_DAYS) {
      await mark(t.id, { ghl_sync_attempts: MAX_ATTEMPTS, ghl_sync_error: `no GHL contact in ${loc.name} after ${NO_CONTACT_GIVE_UP_DAYS} days` });
      return 'gave_up';
    }
    return 'waiting';
  }

  const properties = touchToGhlProperties(t);
  let recordId = t.ghl_record_id;
  if (recordId) {
    const res = await api('PUT', `/objects/${OBJECT_KEY}/records/${recordId}`, { properties }, { locationId: loc.id });
    if (res.status === 404) recordId = null; // deleted in GHL: make it again
    else if (res.status >= 300) throw new Error(`update failed: ${errText(res)}`);
  }
  let created = false;
  if (!recordId) {
    const res = await api('POST', `/objects/${OBJECT_KEY}/records`, { locationId: loc.id, properties });
    if (res.status >= 300) throw new Error(`create failed: ${errText(res)}`);
    recordId = res.data.record?.id || res.data.id;
    created = true;
    // Save the id at once, so a failed link below can't lead to a duplicate record.
    await mark(t.id, { ghl_record_id: recordId, ghl_contact_id: contactId });
  }

  // Link on create, and again on any push that never finished (ghl_synced_at null).
  if (created || !t.ghl_synced_at) {
    const a = await associationFor(loc, api);
    const contactFirst = a.firstObjectKey === 'contact';
    const res = await api('POST', '/associations/relations', {
      locationId: loc.id, associationId: a.id,
      firstRecordId: contactFirst ? contactId : recordId,
      secondRecordId: contactFirst ? recordId : contactId,
    });
    if (res.status >= 300 && !/already/i.test(JSON.stringify(res.data))) throw new Error(`link failed: ${errText(res)}`);
  }

  // Record the version pushed (its updated_at), not the clock: a change that
  // lands while this push is running stays newer, so it goes out next run.
  await mark(t.id, { ghl_contact_id: contactId, ghl_synced_at: t.updated_at, ghl_sync_attempts: 0, ghl_sync_error: null });
  return created ? 'created' : 'updated';
}

/** Push up to `limit` pending touches. Returns counts by outcome. */
async function pushPending({ limit = 300 } = {}) {
  const { data, error } = await supabase
    .from('v_lead_touches_to_push')
    .select('*')
    .order('occurred_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(`v_lead_touches_to_push read failed: ${error.message}`);

  const counts = { created: 0, updated: 0, waiting: 0, gave_up: 0, failed: 0, no_location: 0 };
  for (const t of data || []) {
    const loc = LOCATIONS.find(l => l.slug === t.location_slug);
    if (!loc) { counts.no_location++; continue; }
    try {
      counts[await pushOne(loc, ghl(loc), t)]++;
    } catch (err) {
      counts.failed++;
      await mark(t.id, { ghl_sync_attempts: (t.ghl_sync_attempts || 0) + 1, ghl_sync_error: String(err.message).slice(0, 500) });
    }
  }
  return counts;
}

module.exports = { pushPending, resolveContact };

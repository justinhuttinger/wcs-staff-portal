// GHL object mirror -> GHL. Pushes ghl_object_records (migration 279) into
// each club's custom objects and links every record to its contact.
//
// Work list: v_ghl_object_records_to_push (never pushed, changed since, or
// delete_requested by the rolling window). Rows arrive with their GHL
// properties already formatted by the SQL builders, so this file knows
// nothing about any one object.
//
// Clubs run in parallel (each sub-account has its own GHL rate limit); rows
// within a club run one at a time.

const axios = require('axios');
const supabase = require('../db/supabase');
const LOCATIONS = require('../config/locations');
const { resolveContact } = require('../leadTouch/push');

const BASE_URL = process.env.GHL_BASE_URL || 'https://services.leadconnectorhq.com';
const RATE_LIMIT_MS = 150;
const MAX_ATTEMPTS = 5;
const NO_CONTACT_RETRY_MS = 60 * 60 * 1000;  // no contact yet: look again in an hour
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

/** What a queued row needs. Pure, for tests. */
function planAction(row) {
  if (row.delete_requested) return row.ghl_record_id ? 'delete' : 'drop';
  return row.ghl_record_id ? 'update' : 'create';
}

const associationCache = new Map();
async function associationFor(loc, api, objectKey) {
  const k = `${loc.id}|${objectKey}`;
  if (associationCache.has(k)) return associationCache.get(k);
  const res = await api('GET', '/associations/', null, { locationId: loc.id, limit: 100 });
  if (res.status >= 300) throw new Error(`association list failed: ${errText(res)}`);
  const a = (res.data.associations || []).find(x => [x.firstObjectKey, x.secondObjectKey].includes(objectKey));
  if (!a) throw new Error(`no ${objectKey} <-> contact association in ${loc.name}`);
  associationCache.set(k, a);
  return a;
}

/** A link refused because the contact is gone or in another location. Pure, for tests. */
function isStaleContact(res) {
  return res.status === 422 && /does not exist|has been deleted|location id mismatch/i.test(JSON.stringify(res.data));
}

/** The row's contact in this club, asked of GHL itself (email first, then phone). */
async function liveContact(loc, api, row) {
  const email = row.email?.trim().toLowerCase();
  const digits = (row.phone || '').replace(/\D/g, '').slice(-10);
  const tries = [];
  if (email) tries.push({ email });
  if (digits.length === 10) tries.push({ number: `+1${digits}` });
  for (const q of tries) {
    const res = await api('GET', '/contacts/search/duplicate', null, { locationId: loc.id, ...q });
    const c = res.status < 300 ? res.data?.contact : null;
    if (c?.id && (!c.locationId || c.locationId === loc.id)) return c.id;
  }
  return null;
}

async function mark(id, patch) {
  const { error } = await supabase.from('ghl_object_records').update(patch).eq('id', id);
  if (error) console.error(`[objectMirror] bookkeeping update failed for ${id}: ${error.message}`);
}

async function remove(id) {
  const { error } = await supabase.from('ghl_object_records').delete().eq('id', id);
  if (error) console.error(`[objectMirror] delete failed for ${id}: ${error.message}`);
}

async function pushOne(loc, api, row) {
  const action = planAction(row);
  if (action === 'drop') { await remove(row.id); return 'deleted'; }
  if (action === 'delete') {
    // DELETE takes no locationId (422 "property locationId should not exist").
    const res = await api('DELETE', `/objects/${row.object_key}/records/${row.ghl_record_id}`);
    if (res.status >= 300 && res.status !== 404) throw new Error(`delete failed: ${errText(res)}`);
    await remove(row.id);
    return 'deleted';
  }

  let contactId = await resolveContact(loc, row);
  if (!contactId) {
    const ageDays = (Date.now() - new Date(row.created_at).getTime()) / 864e5;
    if (ageDays > NO_CONTACT_GIVE_UP_DAYS) {
      await mark(row.id, { ghl_sync_attempts: MAX_ATTEMPTS, ghl_sync_error: `no GHL contact in ${loc.name} after ${NO_CONTACT_GIVE_UP_DAYS} days` });
      return 'gave_up';
    }
    await mark(row.id, { ghl_next_try_at: new Date(Date.now() + NO_CONTACT_RETRY_MS).toISOString() });
    return 'waiting';
  }

  let recordId = row.ghl_record_id;
  if (recordId) {
    const res = await api('PUT', `/objects/${row.object_key}/records/${recordId}`, { properties: row.properties }, { locationId: loc.id });
    if (res.status === 404) recordId = null; // deleted in GHL: make it again
    else if (res.status >= 300) throw new Error(`update failed: ${errText(res)}`);
  }
  let created = false;
  if (!recordId) {
    const res = await api('POST', `/objects/${row.object_key}/records`, { locationId: loc.id, properties: row.properties });
    if (res.status >= 300) throw new Error(`create failed: ${errText(res)}`);
    recordId = res.data.record?.id || res.data.id;
    created = true;
    // Save the id at once, so a failed link below can't lead to a duplicate record.
    await mark(row.id, { ghl_record_id: recordId, ghl_contact_id: contactId });
  }

  if (created || !row.ghl_synced_at) {
    const a = await associationFor(loc, api, row.object_key);
    const link = id => {
      const contactFirst = a.firstObjectKey === 'contact';
      return api('POST', '/associations/relations', {
        locationId: loc.id, associationId: a.id,
        firstRecordId: contactFirst ? id : recordId,
        secondRecordId: contactFirst ? recordId : id,
      });
    };
    let res = await link(contactId);
    if (isStaleContact(res)) {
      // The contact was deleted/merged in GHL, or belongs to another club,
      // but our contact mirror still has it. Look it up live and try once more.
      const liveId = await liveContact(loc, api, row);
      if (liveId && liveId !== contactId) {
        contactId = liveId;
        res = await link(contactId);
      }
    }
    if (res.status >= 300 && !/already/i.test(JSON.stringify(res.data))) throw new Error(`link failed: ${errText(res)}`);
  }

  // Record the version pushed (its updated_at), not the clock.
  await mark(row.id, { ghl_contact_id: contactId, ghl_synced_at: row.updated_at, ghl_sync_attempts: 0, ghl_sync_error: null, ghl_next_try_at: null });
  return created ? 'created' : 'updated';
}

async function pushLocation(loc, limit) {
  const counts = { created: 0, updated: 0, deleted: 0, waiting: 0, gave_up: 0, failed: 0 };
  const { data, error } = await supabase
    .from('v_ghl_object_records_to_push')
    .select('*')
    .eq('location_slug', loc.slug)
    .order('delete_requested', { ascending: false })
    .order('occurred_at', { ascending: false, nullsFirst: false })
    .limit(limit);
  if (error) throw new Error(`v_ghl_object_records_to_push read failed: ${error.message}`);
  const api = ghl(loc);
  for (const row of data || []) {
    try {
      counts[await pushOne(loc, api, row)]++;
    } catch (err) {
      counts.failed++;
      await mark(row.id, { ghl_sync_attempts: (row.ghl_sync_attempts || 0) + 1, ghl_sync_error: String(err.message).slice(0, 500) });
    }
  }
  return counts;
}

/** Push up to `limitPerLocation` queued rows in every club, clubs in parallel. */
async function pushPending({ limitPerLocation = 300, log = console } = {}) {
  const results = await Promise.all(LOCATIONS.map(async loc => {
    try {
      return [loc.slug, await pushLocation(loc, limitPerLocation)];
    } catch (err) {
      log.error(`[objectMirror] ${loc.name} push failed: ${err.message}`);
      return [loc.slug, { error: err.message }];
    }
  }));
  return Object.fromEntries(results);
}

module.exports = { pushPending, planAction, isStaleContact };

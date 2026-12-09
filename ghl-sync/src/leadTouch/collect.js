// Lead Touch collectors: write touches into public.lead_touches.
//
//   collectSubmissions()     GHL /forms/submissions -> Facebook lead ads + GHL forms
//   collectWebsiteContacts() ghl_contacts_v2 rows the website tracker created ("External Form")
//
// Both are idempotent: rows key on source_record_id and existing rows are left
// alone (ignoreDuplicates), so the overlapping windows each run uses are safe.

const axios = require('axios');
const supabase = require('../db/supabase');
const { submissionToTouch, contactToWebsiteTouch } = require('./mapping');

const BASE_URL = process.env.GHL_BASE_URL || 'https://services.leadconnectorhq.com';
const PAGE_SIZE = 100;
const UPSERT_BATCH = 200;
const RATE_LIMIT_MS = 150;
// A website contact and a Gravity Forms relay (wp_entry:) for the same person
// within this window are the same submission: keep the relay's richer row.
const SAME_SUBMISSION_MS = 15 * 60 * 1000;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const ymd = d => d.toISOString().slice(0, 10);

async function ghlGet(loc, path, params) {
  const res = await axios.get(`${BASE_URL}${path}`, {
    params: { locationId: loc.id, ...params },
    headers: { Authorization: `Bearer ${loc.apiKey}`, Version: '2021-07-28', Accept: 'application/json' },
    timeout: 30000,
  });
  return res.data;
}

async function saveTouches(rows, { dryRun = false } = {}) {
  if (dryRun || rows.length === 0) return rows.length;
  for (let i = 0; i < rows.length; i += UPSERT_BATCH) {
    const { error } = await supabase
      .from('lead_touches')
      .upsert(rows.slice(i, i + UPSERT_BATCH), { onConflict: 'source_record_id', ignoreDuplicates: true });
    if (error) throw new Error(`lead_touches upsert failed: ${error.message}`);
  }
  return rows.length;
}

async function formNameMap(loc) {
  const names = {};
  try {
    for (let skip = 0; skip < 1000; skip += 50) {
      const data = await ghlGet(loc, '/forms/', { limit: 50, skip });
      const forms = data.forms || [];
      for (const f of forms) names[f.id] = f.name;
      if (forms.length < 50) break;
      await sleep(RATE_LIMIT_MS);
    }
  } catch (err) {
    console.warn(`[leadTouch] ${loc.name} form list failed (${err.message}); form names fall back to the submission`);
  }
  return names;
}

/** GHL form submissions created on/after `since` (Date) for one location. */
async function collectSubmissions(loc, since, { dryRun = false } = {}) {
  const formNames = await formNameMap(loc);
  // endAt excludes its own day, so ask for tomorrow.
  const endAt = ymd(new Date(Date.now() + 864e5));
  let page = 1, seen = 0, kept = 0;
  while (page) {
    const data = await ghlGet(loc, '/forms/submissions', { page, limit: PAGE_SIZE, startAt: ymd(since), endAt });
    const subs = data.submissions || [];
    seen += subs.length;
    const rows = subs.map(s => submissionToTouch(s, loc.slug, formNames)).filter(Boolean);
    kept += await saveTouches(rows, { dryRun });
    page = subs.length === PAGE_SIZE ? (data.meta?.nextPage || null) : null;
    if (page) await sleep(RATE_LIMIT_MS);
  }
  return { seen, kept };
}

/** Website-tracker contacts created on/after `since` (Date) for one location. */
async function collectWebsiteContacts(loc, since, { dryRun = false } = {}) {
  const contacts = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('ghl_contacts_v2')
      .select('id, first_name, last_name, full_name, email, phone, created_at_ghl, attribution_source')
      .eq('location_id', loc.id)
      .eq('source', 'external_form')
      .gte('created_at_ghl', since.toISOString())
      .not('attribution_source', 'is', null)
      .order('created_at_ghl', { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(`ghl_contacts_v2 read failed: ${error.message}`);
    contacts.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  const candidates = contacts.map(c => contactToWebsiteTouch(c, loc.slug)).filter(Boolean);
  if (candidates.length === 0) return { seen: contacts.length, kept: 0 };

  // Skip the ones the Gravity Forms relay already recorded.
  const relayed = new Map();
  const { data: wp, error: wpErr } = await supabase
    .from('lead_touches')
    .select('person_key, occurred_at')
    .eq('location_slug', loc.slug)
    .eq('source_system', 'wp_gravity_forms')
    .gte('occurred_at', new Date(since.getTime() - SAME_SUBMISSION_MS).toISOString());
  // A dry run may run before migration 273 exists; it only needs the counts.
  if (wpErr && !dryRun) throw new Error(`lead_touches relay read failed: ${wpErr.message}`);
  for (const r of wp || []) {
    if (!r.person_key) continue;
    if (!relayed.has(r.person_key)) relayed.set(r.person_key, []);
    relayed.get(r.person_key).push(new Date(r.occurred_at).getTime());
  }
  const key = t => (t.email ? t.email.trim().toLowerCase() : (t.phone || '').replace(/\D/g, '').slice(-10)) || null;
  const rows = candidates.filter(t => {
    const times = relayed.get(key(t));
    const at = new Date(t.occurred_at).getTime();
    return !times || !times.some(x => Math.abs(x - at) <= SAME_SUBMISSION_MS);
  });
  return { seen: contacts.length, kept: await saveTouches(rows, { dryRun }) };
}

module.exports = { collectSubmissions, collectWebsiteContacts, saveTouches };

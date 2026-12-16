// Email sends written in the Marketing instance and delivered one contact at a
// time through each club's GoHighLevel location (Conversations API), so every
// email lands in the contact's GHL conversation like any other message.
//
// Lifecycle: draft -> building (audience resolved from the GHL mirror) ->
// ready -> sending (worker below) -> sent. 'paused' and 'cancelled' stop the
// worker between messages. Every email carries an unsubscribe link that sets
// the contact's Email DND in GHL, and GHL itself refuses to email anyone with
// Email DND, so an unsubscribe can never be sent around.

const { supabaseAdmin } = require('./supabase')
const { ghlFetch, sleep } = require('./ghlClient')
const { CLUBS, envFor } = require('../config/clubs')
const { renderEmail, emailStats } = require('../lib/marketingLeads')

const CONVERSATIONS_VERSION = '2021-04-15'
const CONTACTS_VERSION = '2021-07-28'
const PUBLIC_BASE = () => (process.env.AUTH_API_URL || 'https://api.wcstrength.com').replace(/\/$/, '')
// About 4 messages a second across all clubs: well inside GHL's burst limit
// (100 requests / 10 s per location) with room for everything else using it.
const GAP_MS = Number(process.env.MARKETING_EMAIL_GAP_MS || 250)
const BATCH = 40

function creds(slug) {
  const club = CLUBS.find(c => c.slug === slug)
  if (!club) return null
  const key = envFor(club, 'GHL_API_KEY_')
  const locationId = envFor(club, 'GHL_LOCATION_')
  return key && locationId ? { key, locationId, name: club.name } : null
}

function unsubscribeUrl(token) { return `${PUBLIC_BASE()}/public/marketing-email/unsubscribe/${token}` }

// ---------- Audience ----------

function audienceArgs(a = {}) {
  const clean = v => (Array.isArray(v) ? v.map(x => String(x).toLowerCase().trim()).filter(Boolean).slice(0, 50) : [])
  return {
    p_clubs: (Array.isArray(a.clubs) ? a.clubs : []).filter(s => CLUBS.some(c => c.slug === s)),
    p_tags_any: clean(a.tags_any),
    p_tags_none: clean(a.tags_none),
    p_created_after: /^\d{4}-\d{2}-\d{2}$/.test(a.created_after || '') ? a.created_after : null,
  }
}

// Count and a few examples, without saving anything.
async function previewAudience(audience) {
  const args = audienceArgs(audience)
  if (!args.p_clubs.length) return { count: 0, byClub: {}, sample: [] }
  const rows = await allAudienceRows(args)
  const byClub = {}
  for (const r of rows) byClub[r.location_slug] = (byClub[r.location_slug] || 0) + 1
  return { count: rows.length, byClub, sample: rows.slice(0, 8).map(r => ({ email: r.email, first_name: r.first_name, club: r.location_slug })) }
}

async function allAudienceRows(args) {
  const out = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin.rpc('mkt_email_audience', args).range(from, from + 999)
    if (error) throw error
    out.push(...(data || []))
    if (!data || data.length < 1000) break
    if (out.length > 200000) break
  }
  return out
}

// Resolve the audience into recipient rows. Re-running replaces the queue.
async function buildAudience(sendId) {
  const { data: send, error } = await supabaseAdmin.from('mkt_email_sends').select('*').eq('id', sendId).single()
  if (error) throw error
  if (!['draft', 'ready', 'failed'].includes(send.status)) throw Object.assign(new Error(`Can't rebuild a send that is ${send.status}`), { status: 409 })
  await supabaseAdmin.from('mkt_email_sends').update({ status: 'building', error: null, updated_at: new Date().toISOString() }).eq('id', sendId)
  try {
    const args = audienceArgs(send.audience)
    if (!args.p_clubs.length) throw Object.assign(new Error('Pick at least one club'), { status: 400 })
    const missing = args.p_clubs.filter(s => !creds(s))
    if (missing.length) throw Object.assign(new Error(`No GoHighLevel key for: ${missing.join(', ')}`), { status: 412 })
    const rows = await allAudienceRows(args)
    await supabaseAdmin.from('mkt_email_recipients').delete().eq('send_id', sendId).eq('status', 'queued')
    for (let i = 0; i < rows.length; i += 1000) {
      const chunk = rows.slice(i, i + 1000).map(r => ({ send_id: sendId, location_slug: r.location_slug, contact_id: r.contact_id, email: r.email, first_name: r.first_name }))
      const { error: insErr } = await supabaseAdmin.from('mkt_email_recipients').upsert(chunk, { onConflict: 'send_id,email', ignoreDuplicates: true })
      if (insErr) throw insErr
    }
    const { count } = await supabaseAdmin.from('mkt_email_recipients').select('id', { count: 'exact', head: true }).eq('send_id', sendId)
    await supabaseAdmin.from('mkt_email_sends').update({ status: 'ready', recipients_count: count || 0, built_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', sendId)
    return { count: count || 0 }
  } catch (e) {
    await supabaseAdmin.from('mkt_email_sends').update({ status: 'failed', error: e.message, updated_at: new Date().toISOString() }).eq('id', sendId)
    throw e
  }
}

// ---------- Sending ----------

async function sendOne({ slug, contactId, subject, html, fromEmail }) {
  const c = creds(slug)
  if (!c) throw new Error(`No GoHighLevel key for ${slug}`)
  const body = { type: 'Email', contactId, subject, html }
  if (fromEmail) body.emailFrom = fromEmail
  return ghlFetch('/conversations/messages', c.key, { method: 'POST', body, version: CONVERSATIONS_VERSION })
}

// A test goes to whoever owns that address in the chosen club's GHL.
async function sendTest({ slug, email, send }) {
  const c = creds(slug)
  if (!c) throw Object.assign(new Error(`No GoHighLevel key for ${slug}`), { status: 412 })
  const found = await ghlFetch(`/contacts/search/duplicate?locationId=${encodeURIComponent(c.locationId)}&email=${encodeURIComponent(String(email).toLowerCase().trim())}`, c.key, { version: CONTACTS_VERSION })
  const contact = found?.contact
  if (!contact) throw Object.assign(new Error(`${email} isn't a contact in ${c.name}'s GoHighLevel. Add it there first, or pick another club.`), { status: 404 })
  const html = renderEmail(send, { first_name: contact.firstName || contact.first_name, email }, unsubscribeUrl('00000000-0000-0000-0000-000000000000'))
  const r = await sendOne({ slug, contactId: contact.id, subject: '[Test] ' + send.subject, html, fromEmail: send.from_email })
  return { messageId: r.messageId || r.emailMessageId || null }
}

function classify(err) {
  const m = String(err.message || '').toLowerCase()
  if (m.includes('dnd') || m.includes('unsubscri') || m.includes('do not disturb')) return 'skipped'
  if (m.includes('contact not found') || m.includes('not found')) return 'skipped'
  return 'failed'
}

let running = false
let timer = null

// One pass: start due scheduled sends, then send a batch for each send that is
// going out. Returns how many messages went.
async function tick() {
  if (running) return 0
  running = true
  let sent = 0
  try {
    const now = new Date().toISOString()
    await supabaseAdmin.from('mkt_email_sends')
      .update({ status: 'sending', started_at: now, updated_at: now })
      .eq('status', 'ready').not('scheduled_at', 'is', null).lte('scheduled_at', now)

    const { data: sends } = await supabaseAdmin.from('mkt_email_sends').select('*').eq('status', 'sending').order('started_at').limit(5)
    for (const send of sends || []) sent += await sendBatch(send)
    if (!sent) await syncSomeStats()
  } catch (e) {
    console.error('[marketing-email] tick failed:', e.message)
  } finally {
    running = false
  }
  return sent
}

async function sendBatch(send) {
  const { data: queue, error } = await supabaseAdmin.from('mkt_email_recipients')
    .select('id, location_slug, contact_id, email, first_name, unsub_token')
    .eq('send_id', send.id).eq('status', 'queued').limit(BATCH)
  if (error) throw error
  if (!queue?.length) {
    await supabaseAdmin.from('mkt_email_sends').update({ status: 'sent', finished_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', send.id).eq('status', 'sending')
    return 0
  }
  let n = 0
  for (const r of queue) {
    // Paused or cancelled from the screen: stop between messages.
    if (n % 10 === 0) {
      const { data: cur } = await supabaseAdmin.from('mkt_email_sends').select('status').eq('id', send.id).single()
      if (cur?.status !== 'sending') break
    }
    const html = renderEmail(send, { first_name: r.first_name, email: r.email }, unsubscribeUrl(r.unsub_token))
    try {
      const res = await sendOne({ slug: r.location_slug, contactId: r.contact_id, subject: send.subject, html, fromEmail: send.from_email })
      await supabaseAdmin.from('mkt_email_recipients').update({
        status: 'sent', sent_at: new Date().toISOString(), error: null,
        message_id: res.messageId || res.emailMessageId || null, conversation_id: res.conversationId || null,
      }).eq('id', r.id)
      n++
    } catch (e) {
      await supabaseAdmin.from('mkt_email_recipients').update({ status: classify(e), error: String(e.message).slice(0, 300) }).eq('id', r.id)
    }
    await sleep(GAP_MS)
  }
  return n
}

// ---------- Delivery stats ----------

// Ask GHL what became of sent messages (delivered / opened / clicked /
// bounced). Gentle: a few hundred lookups per call.
async function syncStats(sendId, limit = 300) {
  const stale = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const { data: rows, error } = await supabaseAdmin.from('mkt_email_recipients')
    .select('id, location_slug, message_id, delivery_status')
    .eq('send_id', sendId).eq('status', 'sent').not('message_id', 'is', null)
    .or(`status_checked_at.is.null,status_checked_at.lt.${stale}`)
    .limit(limit)
  if (error) throw error
  let checked = 0
  for (const r of rows || []) {
    if (['clicked', 'failed', 'undelivered'].includes(r.delivery_status)) continue
    const c = creds(r.location_slug)
    if (!c) continue
    try {
      const m = await ghlFetch(`/conversations/messages/${encodeURIComponent(r.message_id)}`, c.key, { version: CONVERSATIONS_VERSION })
      const msg = m.message || m
      const status = String(msg.status || msg.meta?.email?.status || '').toLowerCase() || null
      await supabaseAdmin.from('mkt_email_recipients').update({ delivery_status: status, status_checked_at: new Date().toISOString() }).eq('id', r.id)
      checked++
    } catch (e) {
      await supabaseAdmin.from('mkt_email_recipients').update({ status_checked_at: new Date().toISOString() }).eq('id', r.id)
    }
    await sleep(GAP_MS)
  }
  await supabaseAdmin.from('mkt_email_sends').update({ stats_synced_at: new Date().toISOString() }).eq('id', sendId)
  return { checked }
}

// When nothing is sending, refresh stats for sends from the last 10 days.
async function syncSomeStats() {
  const since = new Date(Date.now() - 10 * 86400000).toISOString()
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const { data } = await supabaseAdmin.from('mkt_email_sends').select('id')
    .eq('status', 'sent').gte('finished_at', since)
    .or(`stats_synced_at.is.null,stats_synced_at.lt.${hourAgo}`)
    .order('finished_at', { ascending: false }).limit(1)
  if (data?.[0]) await syncStats(data[0].id, 150)
}

async function statsFor(sendId) {
  const rows = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin.from('mkt_email_recipients')
      .select('status, delivery_status, unsubscribed_at, location_slug').eq('send_id', sendId).range(from, from + 999)
    if (error) throw error
    rows.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  const byClub = {}
  for (const r of rows) (byClub[r.location_slug] ||= []).push(r)
  return { ...emailStats(rows), byClub: Object.fromEntries(Object.entries(byClub).map(([k, v]) => [k, emailStats(v)])) }
}

// ---------- Unsubscribe ----------

async function unsubscribe(token) {
  const { data: r, error } = await supabaseAdmin.from('mkt_email_recipients').select('id, location_slug, contact_id, email, unsubscribed_at').eq('unsub_token', token).maybeSingle()
  if (error) throw error
  if (!r) return { ok: false }
  if (!r.unsubscribed_at) {
    await supabaseAdmin.from('mkt_email_recipients').update({ unsubscribed_at: new Date().toISOString() }).eq('id', r.id)
    const c = creds(r.location_slug)
    if (c) {
      await ghlFetch(`/contacts/${encodeURIComponent(r.contact_id)}`, c.key, {
        method: 'PUT', version: CONTACTS_VERSION,
        body: { dndSettings: { Email: { status: 'active', message: 'Unsubscribed from a portal marketing email', code: 'portal-unsubscribe' } } },
      }).catch(e => console.error('[marketing-email] GHL DND update failed:', e.message))
    }
  }
  return { ok: true, email: r.email }
}

function startEmailWorker() {
  if (process.env.MARKETING_EMAIL_WORKER_DISABLED === '1' || timer) return
  const loop = async () => {
    const sent = await tick()
    // Straight back to it while a send is going out; otherwise check every 30 s.
    timer = setTimeout(loop, sent ? 1000 : 30 * 1000)
    timer.unref?.()
  }
  timer = setTimeout(loop, 45 * 1000)
  timer.unref?.()
}

module.exports = {
  creds, previewAudience, buildAudience, sendTest, tick, syncStats, statsFor, unsubscribe,
  startEmailWorker, unsubscribeUrl,
}

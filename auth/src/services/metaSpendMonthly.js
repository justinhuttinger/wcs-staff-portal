// Monthly Meta ad spend email, split by club.
//
// Fires at 7am Pacific on the 1st and emails the month that just ended, with
// the month before it for comparison. Two Insights calls per run (one per
// month), at ad set level so a campaign with no club in its name can still be
// placed by its ad set. Cheap against the rate limit
// (see reference: Meta meters total_time per account).
//
// Opt-in: nothing is scheduled until META_SPEND_EMAIL_ENABLED=true.
// Recipient: META_SPEND_EMAIL_TO (comma-separated), required. Kept out of the
// code on purpose: this repo is public.
const cron = require('node-cron')
const sgMail = require('@sendgrid/mail')
const { ALL_CLUBS } = require('../config/clubs')
const { priorMonth, monthBefore, splitByClub, buildEmail } = require('../lib/metaSpendByClub')

const META_API = 'https://graph.facebook.com/v21.0'

function config() {
  const token = process.env.META_ACCESS_TOKEN
  const raw = process.env.META_AD_ACCOUNT_ID
  if (!token || !raw) throw new Error('Meta Ads not configured (META_ACCESS_TOKEN / META_AD_ACCOUNT_ID)')
  return { token, accountId: raw.startsWith('act_') ? raw : `act_${raw}` }
}

// Ad-set-level spend for one date range, every page.
async function fetchSpendRows({ since, until }, { fetchImpl = fetch } = {}) {
  const { token, accountId } = config()
  const url = new URL(`${META_API}/${accountId}/insights`)
  url.searchParams.set('access_token', token)
  url.searchParams.set('level', 'adset')
  url.searchParams.set('fields', 'campaign_id,campaign_name,adset_id,adset_name,spend')
  url.searchParams.set('limit', '500')
  url.searchParams.set('time_range', JSON.stringify({ since, until }))

  const rows = []
  let next = url.toString()
  while (next) {
    const res = await fetchImpl(next)
    const body = await res.json()
    if (body.error) throw new Error(body.error.error_user_msg || body.error.message || 'Meta API error')
    rows.push(...(body.data || []))
    next = body.paging && body.paging.next
  }
  return rows
}

// Build the report for the month before `now` (or an explicit range).
async function buildReport({ now = new Date(), range, deps = {} } = {}) {
  const r = range || priorMonth(now)
  const pr = monthBefore(r)
  const clubs = deps.clubs || ALL_CLUBS
  const fetchRows = deps.fetchSpendRows || fetchSpendRows
  const [cur, prev] = await Promise.all([fetchRows(r), fetchRows(pr)])
  const split = splitByClub(cur, clubs)
  const prior = splitByClub(prev, clubs)
  return { range: r, priorRange: pr, split, prior, email: buildEmail({ range: r, split, prior, priorRange: pr, copyBaseUrl: process.env.AUTH_API_URL || 'https://api.wcstrength.com' }) }
}

function recipients() {
  return (process.env.META_SPEND_EMAIL_TO || '').split(',').map(s => s.trim()).filter(Boolean)
}

async function sendReport(report, { to = recipients(), send } = {}) {
  if (!to.length) throw new Error('META_SPEND_EMAIL_TO not set')
  if (!send) {
    if (!process.env.SENDGRID_API_KEY) throw new Error('SENDGRID_API_KEY not set')
    sgMail.setApiKey(process.env.SENDGRID_API_KEY)
    send = msg => sgMail.send(msg)
  }
  const from = { email: process.env.FROM_EMAIL || 'programs@westcoaststrength.com', name: 'WCS Portal' }
  await send({ to, from, subject: report.email.subject, text: report.email.text, html: report.email.html })
  return { to }
}

async function runOnce(opts = {}) {
  const report = await buildReport(opts)
  const { to } = await sendReport(report, opts)
  console.log(`[metaSpendMonthly] sent ${report.range.label} ($${report.split.total}) to ${to.join(', ')}`)
  return report
}

function start() {
  if (process.env.META_SPEND_EMAIL_ENABLED !== 'true') {
    console.log('[metaSpendMonthly] disabled (set META_SPEND_EMAIL_ENABLED=true to enable)')
    return
  }
  // 7am Pacific on the 1st: the month is closed, and it lands before the day starts.
  cron.schedule('0 7 1 * *', () => {
    runOnce().catch(err => console.error('[metaSpendMonthly] run failed:', err.message))
  }, { timezone: 'America/Los_Angeles' })
  console.log('[metaSpendMonthly] scheduled 1st of each month at 7am Pacific')
}

module.exports = { start, runOnce, buildReport, sendReport, fetchSpendRows, recipients }

// Daily pull of ABC's "Revenue by Profit Center" export from the ABC Arcus
// SFTP server (Globalscape EFT), into the same ingest the emailed CSV uses.
//
// Why this exists alongside the SendGrid email path: a missed email leaves no
// trace, and each email is a single-day snapshot that never sees ABC's later
// back-dated adjustments (NSF reversals, refunds), so stored days drift from
// ABC's live report. The SFTP export is MONTH-TO-DATE, so every run re-imports
// the whole month and ingestParsedRevenue's date-window delete + re-insert
// refreshes days that changed after the fact. On the 1st the file is the whole
// prior month, which closes that month out.
//
// Only the NEWEST profit-center file in the window is imported: an older
// month-to-date file would overwrite fresher numbers. A file already imported
// (same filename, not failed) is skipped, so the second daily run is a no-op
// unless the first one found nothing yet.
//
// Opt-in via REVENUE_SFTP_ENABLED=true. Needs ARCUS_HOST, ARCUS_USER,
// ARCUS_PASS (ARCUS_PORT defaults to 22, ARCUS_DIR to /Corporate).
const cron = require('node-cron')
const { supabaseAdmin } = require('./supabase')
const { parseRevenueCsv } = require('./revenueCsvParser')
const { ingestParsedRevenue } = require('./revenueIngest')
const { sendAlert } = require('./alertSms')
const { recentCsvFiles, isProfitCenterParse, alreadyImported } = require('../lib/revenueSftp')

const LOOKBACK_DAYS = parseInt(process.env.REVENUE_SFTP_LOOKBACK_DAYS, 10) || 3

function config() {
  const host = process.env.ARCUS_HOST
  const username = process.env.ARCUS_USER
  const password = process.env.ARCUS_PASS
  if (!host || !username || !password) return null
  return {
    host,
    port: parseInt(process.env.ARCUS_PORT, 10) || 22,
    username,
    password,
    dir: process.env.ARCUS_DIR || '/Corporate',
  }
}

async function priorSftpImports(filenames) {
  if (!filenames.length) return []
  const { data, error } = await supabaseAdmin
    .from('abc_revenue_imports')
    .select('filename, status')
    .eq('source', 'sftp')
    .in('filename', filenames)
  if (error) throw new Error(`prior import lookup failed: ${error.message}`)
  return data || []
}

async function runOnce() {
  const cfg = config()
  if (!cfg) throw new Error('ARCUS_HOST / ARCUS_USER / ARCUS_PASS not set')

  // Required lazily so the rest of the app never loads ssh2 when this is off.
  const SftpClient = require('ssh2-sftp-client')
  const sftp = new SftpClient()
  await sftp.connect({
    host: cfg.host, port: cfg.port, username: cfg.username, password: cfg.password,
    readyTimeout: 30000,
  })

  try {
    const candidates = recentCsvFiles(await sftp.list(cfg.dir), { lookbackDays: LOOKBACK_DAYS })
    if (!candidates.length) {
      console.log(`[revenueSftp] no csv files in ${cfg.dir} from the last ${LOOKBACK_DAYS} day(s)`)
      return { ok: true, imported: null }
    }

    // Newest first: the first file the profit-center parser accepts is the one.
    for (const f of candidates) {
      const buf = await sftp.get(`${cfg.dir}/${f.name}`)
      const parsed = parseRevenueCsv(Buffer.isBuffer(buf) ? buf : Buffer.from(buf))
      if (!isProfitCenterParse(parsed)) continue

      const prior = await priorSftpImports([f.name])
      if (alreadyImported(f.name, prior)) {
        console.log(`[revenueSftp] newest profit-center file already imported: ${f.name}`)
        return { ok: true, imported: null, latest: f.name }
      }

      const result = await ingestParsedRevenue({
        parsed, source: 'sftp', uploadedBy: null, filename: f.name, emailSubject: null,
      })
      if (!result.ok) throw new Error(`ingest failed for ${f.name}: ${result.error}`)
      console.log(`[revenueSftp] imported ${f.name}: ${result.period_start}..${result.period_end}, ` +
        `${result.row_count} rows, reported ${result.reported_total} computed ${result.computed_total}`)
      return { ok: true, imported: f.name, result }
    }

    console.log(`[revenueSftp] ${candidates.length} recent file(s), none is a Revenue by Profit Center export`)
    return { ok: true, imported: null }
  } finally {
    await sftp.end().catch(() => {})
  }
}

async function runAndReport() {
  try {
    return await runOnce()
  } catch (err) {
    console.error('[revenueSftp] run failed:', err.message)
    const res = await sendAlert(`Revenue SFTP pull failed: ${err.message}. ` +
      `The emailed revenue CSV still runs; check the auth logs.`).catch(() => ({ sent: false }))
    if (!res.sent) console.warn('[revenueSftp] alert not sent; the log above stands')
    return { ok: false, error: err.message }
  }
}

function start() {
  if (process.env.REVENUE_SFTP_ENABLED !== 'true') {
    console.log('[revenueSftp] disabled (set REVENUE_SFTP_ENABLED=true to enable)')
    return
  }
  if (!config()) {
    console.warn('[revenueSftp] enabled but ARCUS_HOST / ARCUS_USER / ARCUS_PASS missing; not scheduled')
    return
  }
  // ABC drops files between about 4 and 8am Pacific. 7:30 catches the usual
  // drop; 12:30 is the retry for a late one and is a no-op otherwise.
  cron.schedule('30 7,12 * * *', () => { runAndReport() }, { timezone: 'America/Los_Angeles' })
  console.log('[revenueSftp] scheduled daily at 7:30am and 12:30pm Pacific')
}

module.exports = { start, runOnce, runAndReport }

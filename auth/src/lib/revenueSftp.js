// Pure helpers for the ABC Arcus SFTP revenue pull. No I/O, so they test
// without a server, a database or the ssh2 dependency.
//
// The Arcus /Corporate folder holds more than one report. Today it is the
// "DRDR" daily-revenue-by-tender export; the "Revenue by Profit Center" export
// is added alongside it. File names are ABC's (report name + a GUID), so the
// job does not trust them to say which report a file is: it parses each
// candidate and keeps the ones the profit-center parser accepts.

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Files worth downloading: plain .csv files modified within the lookback
 * window, newest first. `list` is ssh2-sftp-client's list() output.
 */
function recentCsvFiles(list, { now = Date.now(), lookbackDays = 3 } = {}) {
  const cutoff = now - lookbackDays * DAY_MS
  return (list || [])
    .filter(f => f && f.type !== 'd' && /\.csv$/i.test(f.name || ''))
    .filter(f => Number(f.modifyTime) >= cutoff)
    .sort((a, b) => Number(b.modifyTime) - Number(a.modifyTime))
}

/**
 * A parse result is a profit-center report when the header carried its period
 * and at least one row mapped to a WCS club. A DRDR file parses to neither.
 */
function isProfitCenterParse(parsed) {
  return !!(parsed && parsed.period_start && parsed.period_end
    && Array.isArray(parsed.rows) && parsed.rows.length > 0
    && (!parsed.errors || parsed.errors.length === 0))
}

/**
 * Should this file be ingested? Only the newest profit-center file is used,
 * because every file is month-to-date: an older one would overwrite fresher
 * numbers. Skip it if the same filename was already imported from SFTP.
 */
function alreadyImported(filename, priorImports) {
  return (priorImports || []).some(r => r.filename === filename && r.status !== 'failed')
}

module.exports = { recentCsvFiles, isProfitCenterParse, alreadyImported, DAY_MS }

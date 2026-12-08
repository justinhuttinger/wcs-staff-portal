// Monthly Meta ad spend, split by club.
//
// Pure: the service fetches ad-set-level Insights rows from Meta and hands them
// here. Nothing in this file calls the network, so the split and the email can
// be tested against real-shaped rows.
//
// How a row finds its club. WCS names every campaign after its club
// ("Salem Lead Campaign 2026-11", "Medford - Cold Website Leads"), the same
// convention the Meta Ads page filters on. A campaign without a club in its
// name ("Events Campaign") falls back to its ad set name ("Medford GO"). A row
// that names no club in either lands in Unassigned, which the email shows, so
// spend is never dropped and the per-club lines always add up to the account.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c])

const round2 = n => Math.round(n * 100) / 100
const money = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// The calendar month before `now`, as Meta time_range dates (YYYY-MM-DD).
// `now` is read in Pacific time so a run just after midnight on the 1st still
// reports the month that just ended.
function priorMonth(now = new Date(), timeZone = 'America/Los_Angeles') {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: 'numeric',
  }).formatToParts(now).map(p => [p.type, p.value]))
  let y = Number(parts.year)
  let m = Number(parts.month) - 1 // 1-based month of the PRIOR month
  if (m === 0) { m = 12; y -= 1 }
  return monthRange(y, m)
}

// y, m (1-12) -> { since, until, label }
function monthRange(y, m) {
  const pad = n => String(n).padStart(2, '0')
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  return { since: `${y}-${pad(m)}-01`, until: `${y}-${pad(m)}-${pad(last)}`, label, year: y, month: m }
}

// The month before a monthRange.
function monthBefore(range) {
  return range.month === 1 ? monthRange(range.year - 1, 12) : monthRange(range.year, range.month - 1)
}

// Every name a club answers to in a campaign name: its name and, where it has
// one, its trading name (Milwaukie trades as East Side Athletic Club).
function clubMatchers(clubs) {
  const out = []
  for (const c of clubs || []) {
    for (const n of [c.name, c.tradingName]) {
      if (n) out.push({ needle: String(n).toLowerCase(), club: c.name })
    }
  }
  // Longest first, so a longer name wins over a shorter one it contains.
  return out.sort((a, b) => b.needle.length - a.needle.length)
}

function findClub(text, matchers) {
  const t = String(text || '').toLowerCase()
  if (!t) return null
  const hit = matchers.find(m => t.includes(m.needle))
  return hit ? hit.club : null
}

function clubForRow(row, matchers) {
  return findClub(row.campaign_name, matchers) || findClub(row.adset_name, matchers) || null
}

const UNASSIGNED = 'Unassigned'

// rows: Meta Insights rows ({ campaign_name, adset_name, spend }).
// clubs: registry clubs ({ name, tradingName? }), in house order.
// Returns { total, clubs: [{ club, spend, share, campaigns: [{ name, spend }] }] }
// Clubs with no spend are left out entirely. Unassigned, when present, is last.
function splitByClub(rows, clubs) {
  const matchers = clubMatchers(clubs)
  const byClub = new Map()
  let total = 0
  for (const r of rows || []) {
    const spend = Number(r.spend) || 0
    if (spend <= 0) continue
    total += spend
    const club = clubForRow(r, matchers) || UNASSIGNED
    if (!byClub.has(club)) byClub.set(club, { club, spend: 0, campaigns: new Map() })
    const entry = byClub.get(club)
    entry.spend += spend
    const name = String(r.campaign_name || '(no campaign name)').trim()
    entry.campaigns.set(name, (entry.campaigns.get(name) || 0) + spend)
  }

  const order = (clubs || []).map(c => c.name)
  const rank = name => name === UNASSIGNED ? Infinity : (order.indexOf(name) === -1 ? order.length : order.indexOf(name))
  const list = [...byClub.values()]
    .sort((a, b) => rank(a.club) - rank(b.club) || a.club.localeCompare(b.club))
    .map(e => ({
      club: e.club,
      spend: round2(e.spend),
      share: total > 0 ? e.spend / total : 0,
      campaigns: [...e.campaigns.entries()]
        .map(([name, spend]) => ({ name, spend: round2(spend) }))
        .sort((a, b) => b.spend - a.spend),
    }))
  return { total: round2(total), clubs: list }
}

// One line per club, "Salem, $1,818.54", then the total. Nothing else, so it
// pastes cleanly into a note or a message.
function plainLines(split) {
  return [...split.clubs.map(c => `${c.club}, ${money(c.spend)}`), `Total, ${money(split.total)}`]
}

function changeText(cur, prev) {
  if (prev == null) return ''
  if (prev === 0) return cur > 0 ? 'new' : ''
  const pct = Math.round(((cur - prev) / prev) * 100)
  return (pct > 0 ? '+' : '') + pct + '%'
}

// The email. `prior` is the month before, for the change column; optional.
function buildEmail({ range, split, prior, priorRange, copyBaseUrl }) {
  const prevBy = new Map(((prior && prior.clubs) || []).map(c => [c.club, c.spend]))
  const hasPrior = !!prior
  const priorLabel = priorRange ? priorRange.label.split(' ')[0] : 'prior month'
  const subject = `Meta ad spend by club - ${range.label}: ${money(split.total)}`
  const plain = plainLines(split)
  // Email clients run no script, so Copy is a link to a one-button page with
  // the lines in the URL fragment (routes/publicCopy.js).
  const copyUrl = copyBaseUrl ? `${String(copyBaseUrl).replace(/\/+$/, '')}/public/copy#${encodeURIComponent(plain.join('\n'))}` : null

  const textLines = [
    `Meta ad spend by club, ${range.label} (${range.since} to ${range.until})`,
    '',
    ...plain,
    '',
    ...split.clubs.map(c => {
      const ch = hasPrior ? changeText(c.spend, prevBy.get(c.club) ?? 0) : ''
      return `${c.club}: ${money(c.spend)} (${Math.round(c.share * 100)}%)${ch ? `, ${ch} vs ${priorLabel}` : ''}`
    }),
    '',
    `Total: ${money(split.total)}${hasPrior ? `, ${changeText(split.total, prior.total)} vs ${priorLabel} (${money(prior.total)})` : ''}`,
    '',
    'Campaigns:',
    ...split.clubs.flatMap(c => [`${c.club}`, ...c.campaigns.map(k => `  ${k.name}: ${money(k.spend)}`)]),
  ]

  const th = 'text-align:left;padding:8px 10px;border-bottom:2px solid #111;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#555'
  const td = 'padding:8px 10px;border-bottom:1px solid #e5e5e5;font-size:14px'
  const num = 'text-align:right;font-variant-numeric:tabular-nums'

  const clubRows = split.clubs.map(c => `
      <tr>
        <td style="${td};font-weight:600">${esc(c.club)}</td>
        <td style="${td};${num}">${money(c.spend)}</td>
        <td style="${td};${num};color:#555">${Math.round(c.share * 100)}%</td>
        ${hasPrior ? `<td style="${td};${num};color:#555">${esc(changeText(c.spend, prevBy.get(c.club) ?? 0))}</td>` : ''}
      </tr>`).join('')

  const campaignBlocks = split.clubs.map(c => `
      <tr><td colspan="2" style="padding:14px 10px 4px;font-size:13px;font-weight:700">${esc(c.club)}</td></tr>
      ${c.campaigns.map(k => `
      <tr>
        <td style="padding:3px 10px 3px 22px;font-size:13px;color:#333">${esc(k.name)}</td>
        <td style="padding:3px 10px;font-size:13px;${num};color:#333">${money(k.spend)}</td>
      </tr>`).join('')}`).join('')

  const unassignedNote = split.clubs.some(c => c.club === UNASSIGNED)
    ? `<p style="font-size:13px;color:#a00;margin:12px 0 0">Unassigned = campaigns with no club in the campaign or ad set name. Rename them in Meta so they count toward a club.</p>`
    : ''

  const html = `<!DOCTYPE html>
<html><body style="margin:0;padding:24px;background:#f4f4f4;font-family:Arial,Helvetica,sans-serif;color:#111">
  <div style="max-width:640px;margin:0 auto;background:#fff;border-radius:8px;padding:24px">
    <p style="margin:0;font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#c8102e;font-weight:700">Meta ad spend</p>
    <h1 style="margin:4px 0 2px;font-size:22px">${esc(range.label)}: ${money(split.total)}</h1>
    <p style="margin:0 0 18px;font-size:13px;color:#555">${esc(range.since)} to ${esc(range.until)}${hasPrior ? ` &middot; ${esc(changeText(split.total, prior.total))} vs ${esc(priorLabel)} (${money(prior.total)})` : ''}</p>
    <table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse">
      <tr>
        <th style="${th}">Club</th>
        <th style="${th};${num}">Spend</th>
        <th style="${th};${num}">Share</th>
        ${hasPrior ? `<th style="${th};${num}">vs ${esc(priorLabel)}</th>` : ''}
      </tr>
      ${clubRows}
      <tr>
        <td style="padding:10px;font-size:14px;font-weight:700">Total</td>
        <td style="padding:10px;font-size:14px;font-weight:700;${num}">${money(split.total)}</td>
        <td style="padding:10px"></td>
        ${hasPrior ? `<td style="padding:10px;font-size:14px;${num};color:#555">${esc(changeText(split.total, prior.total))}</td>` : ''}
      </tr>
    </table>
    ${unassignedNote}
    <h2 style="margin:28px 0 6px;font-size:15px">Copy and paste</h2>
    <div style="font-family:Consolas,Menlo,monospace;font-size:13px;line-height:1.6;background:#f6f6f6;border:1px solid #e5e5e5;border-radius:6px;padding:12px 14px">${plain.map(esc).join('<br>')}</div>
    ${copyUrl ? `<p style="margin:10px 0 0"><a href="${esc(copyUrl)}" style="display:inline-block;background:#c8102e;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:10px 18px;border-radius:6px">Copy numbers</a></p>` : ''}
    <h2 style="margin:28px 0 4px;font-size:15px">Campaigns by club</h2>
    <table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse">${campaignBlocks}
    </table>
    <p style="margin:24px 0 0;font-size:12px;color:#888">Spend as Meta reports it for the ad account. Sent by the WCS Staff Portal on the 1st of each month.</p>
  </div>
</body></html>`

  return { subject, text: textLines.join('\n'), html }
}

module.exports = {
  priorMonth, monthRange, monthBefore, clubMatchers, clubForRow, splitByClub, plainLines, buildEmail, UNASSIGNED, money,
}

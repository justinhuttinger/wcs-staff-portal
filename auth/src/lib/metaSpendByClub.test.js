const test = require('node:test')
const assert = require('node:assert')
const { priorMonth, monthRange, monthBefore, splitByClub, buildEmail, UNASSIGNED } = require('./metaSpendByClub')

const CLUBS = [
  { name: 'Salem' }, { name: 'Keizer' }, { name: 'Eugene' }, { name: 'Springfield' },
  { name: 'Clackamas' }, { name: 'Milwaukie', tradingName: 'East Side Athletic Club' }, { name: 'Medford' },
]

test('priorMonth: run on Dec 1 just after midnight Pacific reports November', () => {
  // 08:05 UTC Dec 1 = 00:05 Pacific Dec 1
  const r = priorMonth(new Date('2026-12-01T08:05:00Z'))
  assert.deepStrictEqual([r.since, r.until, r.label], ['2026-11-01', '2026-11-30', 'November 2026'])
})

test('priorMonth: January wraps to December of the year before', () => {
  const r = priorMonth(new Date('2027-01-01T15:00:00Z'))
  assert.deepStrictEqual([r.since, r.until], ['2026-12-01', '2026-12-31'])
})

test('monthRange handles leap February; monthBefore wraps the year', () => {
  assert.strictEqual(monthRange(2028, 2).until, '2028-02-29')
  assert.strictEqual(monthBefore(monthRange(2027, 1)).since, '2026-12-01')
})

test('splitByClub: campaign name decides, ad set name is the fallback, rest is Unassigned', () => {
  const rows = [
    { campaign_name: 'Salem Lead Campaign 2026-11', adset_name: 'Broad', spend: '100.10' },
    { campaign_name: 'Salem Leads Campaign - 2026-10', adset_name: 'Broad', spend: '50.00' },
    { campaign_name: 'Events Campaign', adset_name: 'Medford Pop Up Class', spend: '20' },
    { campaign_name: 'Brand Awareness', adset_name: 'All Oregon', spend: '5.5' },
    { campaign_name: 'Keizer Lead Ad Campaign 2026-11', adset_name: 'x', spend: '0' },
    { campaign_name: 'East Side Athletic Club Promo', adset_name: 'x', spend: '10' },
  ]
  const s = splitByClub(rows, CLUBS)
  assert.strictEqual(s.total, 185.6)
  assert.deepStrictEqual(s.clubs.map(c => [c.club, c.spend]), [
    ['Salem', 150.1], ['Milwaukie', 10], ['Medford', 20], [UNASSIGNED, 5.5],
  ])
  // Zero-spend Keizer is left out entirely.
  assert.ok(!s.clubs.some(c => c.club === 'Keizer'))
  assert.deepStrictEqual(s.clubs[0].campaigns.map(c => c.name), ['Salem Lead Campaign 2026-11', 'Salem Leads Campaign - 2026-10'])
  const sum = s.clubs.reduce((a, c) => a + c.spend, 0)
  assert.strictEqual(Math.round(sum * 100) / 100, s.total)
})

test('splitByClub: one campaign over several ad sets sums into one campaign line', () => {
  const s = splitByClub([
    { campaign_name: 'Eugene Lead', adset_name: 'A', spend: '10' },
    { campaign_name: 'Eugene Lead', adset_name: 'B', spend: '15' },
  ], CLUBS)
  assert.deepStrictEqual(s.clubs[0].campaigns, [{ name: 'Eugene Lead', spend: 25 }])
})

test('buildEmail: subject carries month + total, change column vs prior month, names escaped', () => {
  const range = monthRange(2026, 11)
  const split = splitByClub([
    { campaign_name: 'Salem <Lead>', spend: '200' },
    { campaign_name: 'Keizer Lead', spend: '100' },
  ], CLUBS)
  const prior = splitByClub([{ campaign_name: 'Salem Lead', spend: '100' }], CLUBS)
  const e = buildEmail({ range, split, prior, priorRange: monthBefore(range) })
  assert.strictEqual(e.subject, 'Meta ad spend by club - November 2026: $300.00')
  assert.match(e.text, /Salem: \$200\.00 \(67%\), \+100% vs October/)
  assert.match(e.text, /Keizer: \$100\.00 \(33%\), new vs October/)
  assert.match(e.html, /Salem &lt;Lead&gt;/)
  assert.ok(!e.html.includes('Unassigned ='))
  assert.match(e.text, /^Salem, \$200\.00\nKeizer, \$100\.00\nTotal, \$300\.00$/m)
  assert.match(e.html, /Salem, \$200\.00<br>Keizer, \$100\.00<br>Total, \$300\.00/)
})

test('buildEmail: Copy numbers link carries the club, spend lines in the URL fragment', () => {
  const range = monthRange(2026, 11)
  const split = splitByClub([{ campaign_name: 'Salem Lead', spend: '1818.54' }], CLUBS)
  const e = buildEmail({ range, split, copyBaseUrl: 'https://api.example.com/' })
  const href = e.html.match(/href="([^"]+)"[^>]*>Copy numbers/)[1].replace(/&amp;/g, '&')
  assert.ok(href.startsWith('https://api.example.com/public/copy#'))
  assert.strictEqual(decodeURIComponent(href.split('#')[1]), 'Salem, $1,818.54\nTotal, $1,818.54')
  // No base URL, no button.
  assert.ok(!buildEmail({ range, split }).html.includes('Copy numbers'))
})

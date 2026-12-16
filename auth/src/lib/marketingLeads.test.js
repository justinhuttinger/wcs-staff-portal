const test = require('node:test')
const assert = require('node:assert/strict')
const L = require('./marketingLeads')

const row = (o) => ({ lead_day: '2026-11-03', club: 'salem', source: 'Website', stage_position: 0, status: 'open', page: 'westcoaststrength.com/salem/', medium: 'External Form', ...o })

test('channels fold Lead Sources buckets into Meta / Website / Walk-in / Other', () => {
  assert.equal(L.channelOf('Facebook'), 'meta')
  assert.equal(L.channelOf('Website'), 'website')
  assert.equal(L.channelOf('Walk-in / Manual'), 'walkin')
  assert.equal(L.channelOf('Referral'), 'other')
})

test('summarizeLeads counts the funnel per channel, club and day, zero-filled', () => {
  const rows = [
    row({ source: 'Facebook', stage_position: 1 }),
    row({ source: 'Website', stage_position: 2, status: 'won' }),
    row({ source: 'Walk-in / Manual', club: 'keizer', lead_day: '2026-11-04' }),
    row({ source: 'Website', page: 'westcoaststrength.com/careers/', status: 'lost' }),
  ]
  const s = L.summarizeLeads(rows, [row({ source: 'Facebook' })], { start: '2026-11-01', end: '2026-11-05' })
  const by = Object.fromEntries(s.channels.map(c => [c.key, c]))
  assert.equal(by.meta.leads, 1); assert.equal(by.meta.tours, 1); assert.equal(by.meta.prev.leads, 1)
  assert.equal(by.website.leads, 2); assert.equal(by.website.won, 1); assert.equal(by.website.close_rate, 0.5)
  assert.equal(by.walkin.leads, 1)
  assert.equal(s.total.leads, 4)
  assert.equal(s.daily.length, 5)
  assert.deepEqual(s.daily[2], { day: '2026-11-03', meta: 1, website: 2, walkin: 0, other: 0 })
  assert.equal(s.byClub[0].club, 'salem')
  assert.equal(s.website.kinds.find(k => k.kind === 'Careers').leads, 1)
  assert.equal(s.website.pages.find(p => p.page === '/salem/').won, 1)
})

test('pagePath keeps other hosts, strips the main site', () => {
  assert.equal(L.pagePath('westcoaststrength.com/salem/'), '/salem/')
  assert.equal(L.pagePath('memberservices.westcoaststrength.com/'), 'memberservices.westcoaststrength.com')
  assert.equal(L.pagePath(null), '(no page recorded)')
  assert.equal(L.pageKind('/eugene/membership/'), 'Membership & trial')
  assert.equal(L.pageKind('/salem/'), 'Club & home pages')
})

test('priorWindow is the same length right before', () => {
  assert.deepEqual(L.priorWindow('2026-11-01', '2026-11-30'), { start: '2026-10-02', end: '2026-10-31' })
})

test('reconcileTargets flags layers that do not add up', () => {
  const t = [
    { dimension: 'total', key: 'all', amount: 1000 },
    { dimension: 'club', key: 'salem', amount: 600 },
    { dimension: 'club', key: 'all', amount: 400 },
    { dimension: 'category', key: 'Print', amount: 900 },
    { dimension: 'cell', key: 'Print|salem', amount: 500 },
  ]
  const r = L.reconcileTargets(t, { categories: ['Print'], clubs: ['salem'] })
  assert.equal(r.clubSum, 1000)
  assert.ok(r.issues.some(i => i.startsWith('Category budgets add up to 900')))
  assert.ok(r.issues.some(i => i.startsWith('Corporate: grid has 0')))
  assert.equal(r.cellByClub.salem, 500)
})

test('spreadAnnual keeps cents exact, with seasonality', () => {
  const even = L.spreadAnnual({ 'Print|salem': 1000 }, 2027)
  assert.equal(even.length, 12)
  assert.equal(even[0].month, '2027-01')
  assert.equal(Math.round(even.reduce((a, l) => a + l.amount, 0) * 100), 100000)
  const jan = L.spreadAnnual({ 'Print|all': 1200 }, 2027, [2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1])
  assert.equal(jan[0].amount, 184.61)
  assert.equal(Math.round(jan.reduce((a, l) => a + l.amount, 0) * 100), 120000)
})

test('renderEmail personalizes, escapes and always adds the unsubscribe footer', () => {
  const out = L.renderEmail({ html: '<p>Hi {{first_name | there}}!</p>', preheader: 'For {{first_name}}' }, { first_name: '<Ann>' }, 'https://x/u/1')
  assert.match(out, /Hi &lt;Ann&gt;!/)
  assert.match(out, /href="https:\/\/x\/u\/1"/)
  assert.match(out, /display:none/)
  assert.match(L.renderEmail({ html: 'Hi {{first_name|there}}' }, {}, 'u'), /Hi there/)
  assert.doesNotMatch(L.renderEmail({ html: '<!--wcs-blocks:eyJ0IjoxfQ==--><p>x</p>' }, {}, 'u'), /wcs-blocks/)
})

test('skipReason honours DND and bad emails', () => {
  assert.equal(L.skipReason({ email: 'a@b.co' }), null)
  assert.equal(L.skipReason({ email: 'nope' }), 'no email')
  assert.equal(L.skipReason({ email: 'a@b.co', dnd: true }), 'do not disturb')
  assert.equal(L.skipReason({ email: 'a@b.co', dndSettings: { Email: { status: 'active' } } }), 'unsubscribed from email')
  assert.ok(L.hasAnyTag({ tags: ['VIP'] }, ['vip']))
  assert.ok(!L.hasNoTag({ tags: ['VIP'] }, ['vip']))
})

test('emailStats builds the funnel from GHL delivery statuses', () => {
  const s = L.emailStats([
    { status: 'sent', delivery_status: 'clicked' },
    { status: 'sent', delivery_status: 'opened', unsubscribed_at: 'x' },
    { status: 'sent', delivery_status: 'delivered' },
    { status: 'sent', delivery_status: 'failed' },
    { status: 'skipped' },
  ])
  assert.equal(s.sent, 4); assert.equal(s.delivered, 3); assert.equal(s.opened, 2); assert.equal(s.clicked, 1)
  assert.equal(s.bounced, 1); assert.equal(s.unsubscribed, 1); assert.equal(s.skipped, 1)
  assert.equal(s.open_rate, 2 / 3)
})

test('summarizeVip counts redeemed passes and joins apart from leads', () => {
  const { summarizeVip } = require('./marketingLeads')
  const rows = [
    { lead_day: '2026-11-02', club: 'salem', stage_position: 0, status: 'open' },
    { lead_day: '2026-11-02', club: 'salem', stage_position: 1, status: 'won' },
    { lead_day: '2026-11-03', club: 'eugene', stage_position: 1, status: 'open' },
  ]
  const v = summarizeVip(rows, [rows[0]], { start: '2026-11-01', end: '2026-11-03' })
  assert.equal(v.leads, 3); assert.equal(v.redeemed, 2); assert.equal(v.won, 1)
  assert.equal(v.prev.leads, 1)
  assert.equal(v.byClub[0].club, 'salem')
  assert.deepEqual(v.daily.map(d => d.vip), [0, 2, 1])
})

test('renderSubject fills merge fields as plain text', () => {
  const { renderSubject } = require('./marketingLeads')
  assert.equal(renderSubject('Hey {{ first_name | there }}, {{club}} misses you', { first_name: '', club: 'Salem' }), 'Hey there, Salem misses you')
  assert.equal(renderSubject('{{first_name}} & co', { first_name: 'Ana' }), 'Ana & co')
})

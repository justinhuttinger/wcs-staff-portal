const test = require('node:test')
const assert = require('node:assert')
const { buildL10, isDues } = require('./l10Report')

const clubs = [
  { slug: 'salem', name: 'Salem', clubNumber: '1' },
  { slug: 'eugene', name: 'Eugene', clubNumber: '7655' },
]
const slugForClubNumber = n => ({ 1: 'salem', 7655: 'eugene', '07655': 'eugene' })[n] || null

function win(i, { newM = 10, lost = 5, dues = 1000, training = 300, snacks = 20, refunds = 0 } = {}) {
  return {
    start: `2026-0${7 - i}-01`, end: `2026-0${7 - i}-10`,
    membership: [{ segment: '1', new_members: newM, lost_members: lost }],
    revenue: [
      { slug: 'salem', category: 'Dues', revenue: dues },
      { slug: 'salem', category: 'A2 Exec Dues', revenue: 100 },
      { slug: 'salem', category: 'Training', revenue: training },
      { slug: 'salem', category: 'Snacks', revenue: snacks },
      { slug: 'salem', category: 'Drinks', revenue: 5 },
      { slug: 'salem', category: 'Guest Fee', revenue: 50 },
      { slug: 'salem', category: 'Refunds', revenue: refunds },
    ],
  }
}

test('isDues catches every dues product and nothing else', () => {
  for (const c of ['Dues', 'A2 Exec Dues', 'Paid In Full Dues', 'MBO Dues']) assert.ok(isDues(c), c)
  for (const c of ['Training', 'Annual Fee', 'Snacks']) assert.ok(!isDues(c), c)
})

test('lines are split the way the notes say', () => {
  const windows = Array.from({ length: 7 }, (_, i) => win(i, { refunds: -40 }))
  const out = buildL10(windows, { clubs, slugForClubNumber })
  const salem = out.rows.find(r => r.key === 'salem').current
  assert.equal(salem.dues, 1100)
  assert.equal(salem.pt, 300)
  assert.equal(salem.pos, 25)
  assert.equal(salem['pos:Snacks'], 20)
  // Total is every center, refunds netted: 1000+100+300+20+5+50-40
  assert.equal(salem.total, 1435)
  assert.equal(salem.net, 5)
})

test('last month is window 1; the average is windows 1..6 and excludes the current one', () => {
  const windows = [
    win(0, { newM: 100, dues: 9999 }),
    win(1, { newM: 20 }), win(2, { newM: 10 }), win(3, { newM: 10 }),
    win(4, { newM: 10 }), win(5, { newM: 10 }), win(6, { newM: 0 }),
  ]
  const out = buildL10(windows, { clubs, slugForClubNumber })
  assert.equal(out.totals.lastMonth.newMembers.base, 20)
  assert.equal(out.totals.lastMonth.newMembers.delta, 80)
  assert.equal(out.totals.avg6.newMembers.base, 10)
  assert.equal(out.totals.avg6.newMembers.pct, 900)
  assert.equal(out.totals.avg6.dues.base, 1100)
  assert.equal(out.totals.history.length, 6)
})

test('a club with no activity is a row of zeros, not a missing row', () => {
  const windows = Array.from({ length: 7 }, (_, i) => win(i))
  const out = buildL10(windows, { clubs, slugForClubNumber })
  const eugene = out.rows.find(r => r.key === 'eugene')
  assert.equal(eugene.current.total, 0)
  assert.equal(eugene.lastMonth.total.pct, null)
})

test('net members across zero has a delta but no percentage', () => {
  const windows = [win(0, { newM: 5, lost: 10 }), ...Array.from({ length: 6 }, (_, i) => win(i + 1, { newM: 10, lost: 5 }))]
  const out = buildL10(windows, { clubs, slugForClubNumber })
  assert.equal(out.totals.lastMonth.net.delta, -10)
  assert.equal(out.totals.lastMonth.net.pct, null)
})

test('PT Day Ones: set / show / close per club and in total, compared like any count', () => {
  const d1 = (set, show, close) => [{ club_number: '1', set_to_date: set, show_count: show, close_count: 0, total_close_count: close }]
  const windows = Array.from({ length: 7 }, (_, i) => ({ ...win(i), dayOnes: i === 0 ? d1(20, 12, 5) : d1(10, 6, 2) }))
  const out = buildL10(windows, { clubs, slugForClubNumber })
  const salem = out.rows.find(r => r.key === 'salem')
  assert.equal(salem.current.dayOneSet, 20)
  assert.equal(salem.current.dayOneShow, 12)
  // Close is the Total Sale count, not the first-visit one.
  assert.equal(salem.current.dayOneClose, 5)
  assert.equal(salem.lastMonth.dayOneSet.delta, 10)
  assert.equal(out.totals.avg6.dayOneClose.base, 2)
  assert.ok(out.metrics.find(m => m.key === 'dayOnes').stages.length === 3)
  // A metric between the membership lines and the revenue lines.
  const keys = out.metrics.map(m => m.key)
  assert.ok(keys.indexOf('dayOnes') > keys.indexOf('net') && keys.indexOf('dayOnes') < keys.indexOf('dues'))
})

test('Total Members is the count at each window end, per club and summed', () => {
  const windows = Array.from({ length: 7 }, (_, i) => ({
    ...win(i),
    members: [{ club_number: '1', members: 1000 - i * 10 }, { club_number: '07655', members: 500 }],
  }))
  const out = buildL10(windows, { clubs, slugForClubNumber })
  assert.equal(out.metrics[0].key, 'totalMembers')
  assert.equal(out.rows.find(r => r.key === 'salem').current.totalMembers, 1000)
  assert.equal(out.rows.find(r => r.key === 'eugene').current.totalMembers, 500)
  assert.equal(out.totals.current.totalMembers, 1500)
  assert.equal(out.totals.lastMonth.totalMembers.base, 1490)
  // Mean of 1490..1440 = 1465
  assert.equal(out.totals.avg6.totalMembers.base, 1465)
})

test('Wilsonville PT includes Fitness Services- FS; other clubs do not', () => {
  const wclubs = [...clubs, { slug: 'wilsonville', name: 'Wilsonville', clubNumber: '8711' }]
  const slugFor = n => (String(n) === '8711' ? 'wilsonville' : slugForClubNumber(n))
  const windows = Array.from({ length: 7 }, () => ({
    start: '2026-11-01', end: '2026-11-10', membership: [],
    revenue: [
      { slug: 'wilsonville', category: 'Fitness Services- Fs', revenue: 2000 },
      { slug: 'wilsonville', category: 'Training', revenue: 50 },
      { slug: 'salem', category: 'Fitness Services- Fs', revenue: 999 },
    ],
  }))
  const out = buildL10(windows, { clubs: wclubs, slugForClubNumber: slugFor })
  assert.equal(out.rows.find(r => r.key === 'wilsonville').current.pt, 2050)
  assert.equal(out.rows.find(r => r.key === 'salem').current.pt, 0)
})

test('Wilsonville leaves out Apartment Resident and KIDS; other clubs keep them', () => {
  const wclubs = [...clubs, { slug: 'wilsonville', name: 'Wilsonville', clubNumber: '8711' }]
  const slugFor = n => (String(n) === '8711' ? 'wilsonville' : slugForClubNumber(n))
  const windows = Array.from({ length: 7 }, () => ({
    start: '2026-11-01', end: '2026-11-30', revenue: [],
    membership: [{ segment: '8711', new_members: 110, lost_members: 180 }, { segment: '1', new_members: 10, lost_members: 5 }],
    members: [
      { club_number: '8711', membership_type: 'Basic', members: 3000 },
      { club_number: '8711', membership_type: 'Apartment Resident', members: 343 },
      { club_number: '8711', membership_type: 'KIDS', members: 81 },
      { club_number: '1', membership_type: 'Apartment Resident', members: 7 },
      { club_number: '1', membership_type: 'Basic', members: 900 },
    ],
    skippedMembership: {
      wilsonville: [
        { segment: 'Basic', new_members: 85, lost_members: 145 },
        { segment: 'Apartment Resident', new_members: 19, lost_members: 34 },
        { segment: 'KIDS', new_members: 6, lost_members: 1 },
      ],
    },
  }))
  const out = buildL10(windows, { clubs: wclubs, slugForClubNumber: slugFor })
  const w = out.rows.find(r => r.key === 'wilsonville').current
  assert.equal(w.totalMembers, 3000)
  assert.equal(w.newMembers, 85)
  assert.equal(w.lostMembers, 145)
  assert.equal(w.net, -60)
  assert.equal(out.rows.find(r => r.key === 'salem').current.totalMembers, 907)
  assert.equal(out.totals.current.totalMembers, 3907)
})

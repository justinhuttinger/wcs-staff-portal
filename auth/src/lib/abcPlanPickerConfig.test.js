const test = require('node:test')
const assert = require('node:assert/strict')
const { normalizePickerConfig, parseStored, resolveForClub } = require('./abcPlanPickerConfig')

test('keeps tabs in order, trims, drops blanks', () => {
  const { config, errors } = normalizePickerConfig({
    tabs: [{ name: ' 27c  to Join ', label: '27¢ to Join!', start: '2026-12-20', end: '2027-01-01' }, { name: '' }, { name: 'Single' }],
    plans: [{ match: '  ', hidden: true }, { match: 'Z - STAFF', hidden: true }],
  })
  assert.deepEqual(errors, [])
  assert.deepEqual(config.tabs, [
    { name: '27c to Join', label: '27¢ to Join!', start: '2026-12-20', end: '2027-01-01', hidden: false },
    { name: 'Single', label: null, start: null, end: null, hidden: false },
  ])
  assert.deepEqual(config.plans, [{ match: 'Z - STAFF', start: null, end: null, hidden: true }])
})

test('flags bad dates, reversed windows, duplicates, Other and do-nothing plan rules', () => {
  const { errors } = normalizePickerConfig({
    tabs: [{ name: 'A', start: '12/20/2026' }, { name: 'B', start: '2027-01-02', end: '2027-01-01' }, { name: 'a' }, { name: 'Other' }],
    plans: [{ match: 'x' }],
  })
  assert.equal(errors.length, 5)
  assert.match(errors.join('\n'), /date like/)
  assert.match(errors.join('\n'), /after the start/)
  assert.match(errors.join('\n'), /listed twice/)
  assert.match(errors.join('\n'), /always last/)
  assert.match(errors.join('\n'), /set a start or remove date/)
})

test('stored value: bad JSON or nothing means built-in rules', () => {
  assert.equal(parseStored(null), null)
  assert.equal(parseStored('{oops'), null)
  assert.deepEqual(parseStored('{"tabs":[{"name":"Single"}]}').tabs[0].name, 'Single')
})

test('clubs with their own settings; everyone else uses all-clubs', () => {
  const { config, errors } = normalizePickerConfig({
    tabs: [{ name: 'Single' }],
    clubs: { 30935: { tabs: [{ name: '27c to Join', end: '2027-01-01' }], plans: [] }, bad: { tabs: [] }, 7655: null },
  }, n => (n === '30935' ? 'Salem' : n))
  assert.deepEqual(errors, [])
  assert.deepEqual(Object.keys(config.clubs), ['30935'])
  assert.equal(resolveForClub(config, '30935').tabs[0].name, '27c to Join')
  assert.equal(resolveForClub(config, '7655').tabs[0].name, 'Single')
  assert.equal(resolveForClub(config, '').tabs[0].name, 'Single')
  assert.equal(resolveForClub(null, '30935'), null)
  const bad = normalizePickerConfig({ clubs: { 30935: { tabs: [{ name: 'Other' }] } } }, () => 'Salem')
  assert.match(bad.errors[0], /^Salem: tab "Other"/)
})

test('categories: switch, dates, one category per plan, no "Other"', () => {
  const { config, errors } = normalizePickerConfig({
    clubs: { 30935: { categories: [
      { name: 'Promo', active: 'dates', start: '2026-12-20', end: '2027-01-01', plans: ['6. 27c - Single - CC', ' '] },
      { name: 'Singles', active: 'bogus', plans: ['1. Single - 1 Year - CC', '1. single - 1 year - cc'] },
      { name: 'Again', plans: ['6. 27C - SINGLE - CC'] },
      { name: 'other' },
    ] } },
  }, () => 'Salem')
  const cats = config.clubs['30935'].categories
  assert.deepEqual(cats.map(c => [c.name, c.active, c.plans.length]), [['Promo', 'dates', 1], ['Singles', 'on', 1], ['Again', 'on', 0]])
  assert.equal(errors.length, 2)
  assert.match(errors[0], /is in both "Promo" and "Again"/)
  assert.match(errors[1], /kept for unsorted/)
  assert.equal(resolveForClub(config, '30935').categories.length, 3)
  assert.deepEqual(resolveForClub(config, '7655').categories, [])
})

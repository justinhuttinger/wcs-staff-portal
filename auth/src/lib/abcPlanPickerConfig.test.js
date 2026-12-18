const test = require('node:test')
const assert = require('node:assert/strict')
const { normalizePickerConfig, parseStored } = require('./abcPlanPickerConfig')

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

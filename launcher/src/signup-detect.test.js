// Pure sign-up / POS detection helpers, pulled out of the sandboxed preload source.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')

const src = fs.readFileSync(path.join(__dirname, 'abc-scraper.js'), 'utf8')
const grab = (re) => re.exec(src)[0]
const code = [
  grab(/function posSaleState\([\s\S]*?\r?\n}\r?\n/),
  grab(/function readDueToday\([\s\S]*?\r?\n}\r?\n/),
].join('\n')
const { posSaleState, readDueToday } = new Function(code + 'return { posSaleState, readDueToday }')()

const PLACEHOLDER = 'Last sale receipt number'

test('pending sale before payment', () => {
  assert.deepEqual(posSaleState({ pendingTransactionId: 'T', pendingPosTransactionActive: true }, PLACEHOLDER),
    { pendingId: 'T', active: true, paid: false })
})

test('paid after checkout', () => {
  assert.deepEqual(posSaleState({ pendingTransactionId: 'T', pendingPosTransactionActive: false }, ' 30935-34-198 '),
    { pendingId: 'T', active: false, paid: true })
})

test('void does not count as paid', () => {
  assert.equal(posSaleState({ pendingTransactionId: 'T', pendingPosTransactionActive: true }, '30935-34-198').paid, false)
})

test('no receipt yet is not paid', () => {
  assert.equal(posSaleState({ pendingTransactionId: 'T', pendingPosTransactionActive: false }, PLACEHOLDER).paid, false)
})

test('no page object', () => {
  assert.deepEqual(posSaleState(null, ''), { pendingId: '', active: false, paid: false })
})

function fakeDoc(values) {
  const inputs = values.map(v => ({ value: v }))
  return { querySelectorAll: (sel) => (/FIRST_MONTH_CODE/.test(sel) ? inputs : []) }
}

test('due today sums the first-month inputs', () => {
  assert.equal(readDueToday(fakeDoc(['35.00', '0'])), 35)
  assert.equal(readDueToday(fakeDoc(['$1,250.50'])), 1250.5)
  assert.equal(readDueToday(fakeDoc(['0.00'])), 0)
})

test('due today unknown -> null', () => {
  assert.equal(readDueToday(fakeDoc([])), null)
  assert.equal(readDueToday(fakeDoc(['abc'])), null)
  assert.equal(readDueToday(fakeDoc([''])), null)
  assert.equal(readDueToday(null), null)
})

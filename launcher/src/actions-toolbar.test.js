// Actions toolbar page rules, pulled out of the sandboxed preload source.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')

const src = fs.readFileSync(path.join(__dirname, 'abc-scraper.js'), 'utf8')
const grab = (re) => re.exec(src)[0]
const isSignupPath = new Function(grab(/function isSignupPath\([\s\S]*?\r?\n}\r?\n/) + 'return isSignupPath')()

test('Agreement Entry sign-up pages count as sign-up', () => {
  assert.equal(isSignupPath('/eae.spr'), true)
  assert.equal(isSignupPath('/eae/billing.spr'), true)
  assert.equal(isSignupPath('/EAE/Personal.spr'), true)
})

test('member record and other pages do not', () => {
  assert.equal(isSignupPath('/AgreementCommand-AgreementTag/AgreementCommand.pml'), false)
  assert.equal(isSignupPath('/RecurringServiceCommand.pml'), false)
  assert.equal(isSignupPath('/eaeOther.spr'), false)
  assert.equal(isSignupPath(''), false)
  assert.equal(isSignupPath(null), false)
})

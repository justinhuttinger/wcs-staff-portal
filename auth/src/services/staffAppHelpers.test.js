const test = require('node:test')
const assert = require('node:assert')
const {
  parseConfig, validateConfig, normalizeGoogleEmail, parseRedemptionCodes, explainGroupError,
} = require('./staffAppHelpers')

test('parseConfig keeps known keys and fills defaults', () => {
  const c = parseConfig(JSON.stringify({ android_optin_url: ' https://x ', junk: 1 }))
  assert.strictEqual(c.android_optin_url, 'https://x')
  assert.strictEqual(c.android_group_email, '')
  assert.ok(!('junk' in c))
  assert.deepStrictEqual(parseConfig('not json'), parseConfig(null))
})

test('validateConfig rejects bad links and emails', () => {
  assert.ok(validateConfig({ android_optin_url: 'http://play.google.com' }).error)
  assert.ok(validateConfig({ android_group_email: 'nope' }).error)
  assert.ok(validateConfig({ android_optin_url: 'https://play.google.com/apps/testing/com.x', google_admin_email: 'a@b.co' }).config)
})

test('normalizeGoogleEmail lowercases and validates', () => {
  assert.strictEqual(normalizeGoogleEmail('  Jane.Doe@Gmail.com '), 'jane.doe@gmail.com')
  assert.strictEqual(normalizeGoogleEmail('jane'), null)
  assert.strictEqual(normalizeGoogleEmail(''), null)
})

test('parseRedemptionCodes reads Apple CSV, links and bare codes, without duplicates', () => {
  const csv = [
    'Code,Code Redemption Link',
    'ABCD1234EFGH,https://apps.apple.com/redeem?code=ABCD1234EFGH&ctx=apps',
    'ZXCV5678BNMM,https://apps.apple.com/redeem?code=ZXCV5678BNMM&ctx=apps',
  ].join('\n')
  const out = parseRedemptionCodes(csv)
  assert.deepStrictEqual(out.map(c => c.code), ['ABCD1234EFGH', 'ZXCV5678BNMM'])
  assert.match(out[0].url, /^https:\/\/apps\.apple\.com\/redeem\?code=ABCD1234EFGH/)

  const bare = parseRedemptionCodes('QWER1234TYUI\nqwer1234tyui\n')
  assert.deepStrictEqual(bare, [{ code: 'QWER1234TYUI', url: 'https://apps.apple.com/redeem?code=QWER1234TYUI' }])
  assert.deepStrictEqual(parseRedemptionCodes('Code\nhello'), [])
})

test('explainGroupError', () => {
  assert.deepStrictEqual(explainGroupError(409, {}), { ok: true, already: true })
  assert.strictEqual(explainGroupError(403, { error: { message: 'Not Authorized to access this resource/api' } }).reason, 'not_authorized')
  assert.strictEqual(explainGroupError(412, { error: { message: 'Cannot add external member' } }).reason, 'external_blocked')
  assert.strictEqual(explainGroupError(404, {}).reason, 'group_not_found')
  const disabled = explainGroupError(403, { error: { message: 'Admin SDK API has not been used in project 123 before or it is disabled.' } })
  assert.strictEqual(disabled.reason, 'api_disabled')
  assert.match(explainGroupError(403, { error: { message: 'Not Authorized to access this resource/api' } }).message, /Not Authorized to access/)
})

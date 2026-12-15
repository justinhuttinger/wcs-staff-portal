const test = require('node:test')
const assert = require('node:assert')
const crypto = require('crypto')
const jwt = require('jsonwebtoken')
const { buildAssertion, parseKey } = require('./googleDelegated')

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' })

test('parseKey reads the key file and restores escaped line breaks', () => {
  const raw = JSON.stringify({ client_email: 'sa@p.iam.gserviceaccount.com', private_key: pem.replace(/\n/g, '\\n') })
  const k = parseKey(raw)
  assert.strictEqual(k.client_email, 'sa@p.iam.gserviceaccount.com')
  assert.ok(k.private_key.includes('\n-----END PRIVATE KEY-----'))
  assert.strictEqual(parseKey(''), null)
  assert.strictEqual(parseKey('not json'), null)
  assert.strictEqual(parseKey('{"client_email":"x"}'), null)
})

test('buildAssertion signs a delegation request for the staff member', () => {
  const key = { client_email: 'sa@p.iam.gserviceaccount.com', private_key: pem }
  const a = buildAssertion(key, 'kayla@example.com', 'scope-x', 1000)
  const c = jwt.verify(a, publicKey.export({ type: 'spki', format: 'pem' }), { algorithms: ['RS256'], ignoreExpiration: true })
  assert.deepStrictEqual(
    { iss: c.iss, sub: c.sub, scope: c.scope, aud: c.aud, iat: c.iat, exp: c.exp },
    { iss: key.client_email, sub: 'kayla@example.com', scope: 'scope-x', aud: 'https://oauth2.googleapis.com/token', iat: 1000, exp: 4600 },
  )
})

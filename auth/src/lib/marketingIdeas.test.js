'use strict'
const test = require('node:test')
const assert = require('node:assert')
const I = require('./marketingIdeas')

test('cleanBrief keeps known values and caps the rest', () => {
  const b = I.cleanBrief({ format: 'reel', goal: 'nope', count: 99, clubs: ['salem', 7], offer: 'x'.repeat(900) })
  assert.strictEqual(b.format, 'reel')
  assert.strictEqual(b.goal, 'leads')
  assert.strictEqual(b.count, 8)
  assert.deepStrictEqual(b.clubs, ['salem'])
  assert.strictEqual(b.offer.length, 400)
  assert.strictEqual(b.use_trends, true)
  assert.strictEqual(I.cleanBrief({ use_trends: false }).use_trends, false)
})

test('parseTrendReport reads the tagged JSON and drops junk', () => {
  const text = 'Here you go\n<report>\n```json\n{"summary":"Big one","trends":[{"name":"Hyrox","what":"Race","sources":[{"title":"a","url":"https://x.com/a"},{"title":"bad","url":"javascript:alert(1)"}]},{"name":""}],"moments":[{"date":"2027-01-01","name":"New Year","angle":"Resolutions"}]}\n```\n</report>'
  const r = I.parseTrendReport(text)
  assert.strictEqual(r.summary, 'Big one')
  assert.strictEqual(r.trends.length, 1)
  assert.deepStrictEqual(r.trends[0].sources.map(s => s.url), ['https://x.com/a'])
  assert.strictEqual(r.moments[0].name, 'New Year')
  assert.strictEqual(I.parseTrendReport('no json here'), null)
  assert.ok(I.parseTrendReport('blah {"trends":[{"name":"A","what":"B"}]} end'))
})

test('the schema requires every property (structured output rule)', () => {
  const walk = (s) => {
    if (s.type === 'object') {
      assert.deepStrictEqual([...s.required].sort(), Object.keys(s.properties).sort())
      assert.strictEqual(s.additionalProperties, false)
      Object.values(s.properties).forEach(walk)
    }
    if (s.type === 'array') walk(s.items)
  }
  walk(I.IDEAS_SCHEMA)
})

test('cleanIdea fills defaults and strips unsafe urls', () => {
  const d = I.cleanIdea({ title: 'T', format: 'weird', references: [{ title: 'r', url: 'ftp://x' }], production: { effort: 'huge' } })
  assert.strictEqual(d.format, 'social_post')
  assert.strictEqual(d.production.effort, 'phone')
  assert.strictEqual(d.references[0].url, '')
  assert.deepStrictEqual(d.copy.hashtags, [])
})

test('ideaText and the prompt include the useful parts', () => {
  const d = I.cleanIdea({ title: 'Coach POV', hook: 'You vs the sled', script: [{ part: '0-3s', direction: 'Close up', words: 'Ready?' }], copy: { headline: 'Push it', hashtags: ['gym'] }, shot_list: ['Sled push'] })
  const t = I.ideaText(d)
  assert.match(t, /0-3s \| Close up/)
  assert.match(t, /#gym/)
  assert.match(t, /- Sled push/)
  const p = I.ideaUserPrompt({ brief: I.cleanBrief({ count: 3, offer: '$0 enrollment' }), clubNames: ['Salem'], today: '2026-12-16',
    trends: { date: '2026-12-15', summary: 'S', trends: [{ name: 'Hyrox', what: 'w', how_to_use: 'h', sources: [] }], moments: [] },
    history: { ads: [{ name: 'Ad', leads: 9, cpl: '12.00' }], posts: [], emails: [] }, liked: [{ title: 'L', hook: 'h' }], passed: [], recent: ['Old'] })
  assert.match(p, /3 complete marketing ideas/)
  assert.match(p, /\$0 enrollment/)
  assert.match(p, /Hyrox/)
  assert.match(p, /9 leads at \$12.00/)
  assert.match(p, /do not repeat/)
})

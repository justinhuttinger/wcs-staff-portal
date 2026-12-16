const test = require('node:test')
const assert = require('node:assert')
const { buildLeadFormBody, normalizeForm, flattenLead } = require('./metaLeadForm')

const base = {
  name: 'Salem free week',
  privacy_url: 'https://example.com/privacy',
  questions: [{ type: 'FULL_NAME' }, { type: 'EMAIL' }, { type: 'PHONE' }],
  thank_you: { website_url: 'https://example.com', button_type: 'VIEW_WEBSITE' },
}

test('builds a minimal form', () => {
  const b = buildLeadFormBody(base)
  assert.deepStrictEqual(b.questions, [{ type: 'FULL_NAME' }, { type: 'EMAIL' }, { type: 'PHONE' }])
  assert.strictEqual(b.privacy_policy.url, 'https://example.com/privacy')
  assert.strictEqual(b.follow_up_action_url, 'https://example.com')
  assert.strictEqual(b.thank_you_page.button_type, 'VIEW_WEBSITE')
  assert.strictEqual(b.is_optimized_for_quality, false)
  assert.ok(!b.context_card)
})

test('custom questions get keys and options', () => {
  const b = buildLeadFormBody({ ...base, questions: [{ type: 'EMAIL' }, { type: 'CUSTOM', label: 'Main goal?', kind: 'choice', options: ['Lose weight', 'Get strong', ''] }, { type: 'CUSTOM', label: 'Anything else?' }] })
  assert.strictEqual(b.questions[1].key, 'main_goal')
  assert.deepStrictEqual(b.questions[1].options.map(o => o.value), ['Lose weight', 'Get strong'])
  assert.ok(!b.questions[2].options)
})

test('rejects bad input', () => {
  assert.throws(() => buildLeadFormBody({ ...base, name: '' }), /name/)
  assert.throws(() => buildLeadFormBody({ ...base, privacy_url: 'example.com' }), /privacy/)
  assert.throws(() => buildLeadFormBody({ ...base, questions: [{ type: 'CUSTOM', label: 'Pick', kind: 'choice', options: ['one'] }] }), /two answers/)
  assert.throws(() => buildLeadFormBody({ ...base, questions: [{ type: 'CUSTOM', label: 'Same' }, { type: 'CUSTOM', label: 'Same' }] }), /same text/)
})

test('intro as a list', () => {
  const b = buildLeadFormBody({ ...base, intro: { title: 'Free week', style: 'list', body: 'Coaching\n\nAll classes' } })
  assert.strictEqual(b.context_card.style, 'LIST_STYLE')
  assert.deepStrictEqual(b.context_card.content, ['Coaching', 'All classes'])
})

test('round-trips through normalizeForm', () => {
  const b = buildLeadFormBody({ ...base, higher_intent: true, questions: [{ type: 'EMAIL' }, { type: 'CUSTOM', label: 'Goal', kind: 'choice', options: ['A', 'B'] }] })
  const n = normalizeForm({ id: '1', ...b, privacy_policy_url: b.privacy_policy.url, is_optimized_for_quality: true })
  assert.strictEqual(n.higher_intent, true)
  assert.deepStrictEqual(n.questions[1], { type: 'CUSTOM', key: 'goal', label: 'Goal', kind: 'choice', options: ['A', 'B'] })
  const again = buildLeadFormBody({ ...n, name: 'Copy' })
  assert.deepStrictEqual(again.questions, b.questions)
})

test('flattens a lead with question labels', () => {
  const form = normalizeForm({ questions: [{ type: 'CUSTOM', key: 'goal', label: 'Main goal' }] })
  const l = flattenLead({ id: '9', created_time: 't', field_data: [{ name: 'goal', values: ['Strength'] }, { name: 'full_name', values: ['Ana B'] }] }, form)
  assert.deepStrictEqual(l.answers, { 'Main goal': 'Strength', 'full name': 'Ana B' })
})

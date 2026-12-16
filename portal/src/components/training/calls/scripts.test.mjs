import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pickScript, fillScript, BUILTIN } from './scripts.js'

const CLUB = [
  { name: 'New Lead Call Script', script: 'Hey {{contact.first_name}}' },
  { name: 'Trial-Ending Call Script', script: 'Trial ending' },
  { name: 'VIP Call Script', script: 'VIP' },
]

test('pickScript finds the club script for the call type', () => {
  assert.equal(pickScript(CLUB, 'cold_lead').name, 'New Lead Call Script')
  assert.equal(pickScript(CLUB, 'expired_trial').name, 'Trial-Ending Call Script')
  assert.equal(pickScript(CLUB, 'mid_trial').name, 'VIP Call Script')
})

test('pickScript falls back to the built-in script', () => {
  assert.equal(pickScript(CLUB, 'new_member'), BUILTIN.new_member)
  assert.equal(pickScript([], 'cold_lead'), BUILTIN.cold_lead)
  assert.equal(pickScript(null, 'nope'), BUILTIN.cold_lead)
})

test('fillScript fills known merge fields and leaves others', () => {
  const out = fillScript('Hi {{contact.first_name}}, {{ user.first_name }} at {{location.name}}. {{custom_values.offer}}', { lead: 'Jordan Reyes', rep: 'Casey Example', club: 'Salem' })
  assert.equal(out, 'Hi Jordan, Casey at Salem. {{custom_values.offer}}')
  assert.equal(fillScript('Hi {{contact.first_name}}'), 'Hi there')
})

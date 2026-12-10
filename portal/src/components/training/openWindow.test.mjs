import { test } from 'node:test'
import assert from 'node:assert/strict'

// TrainingApp.jsx is JSX; read its two pure helpers' source and evaluate them standalone.
import { readFileSync } from 'node:fs'
const src = readFileSync(new URL('./TrainingApp.jsx', import.meta.url), 'utf8')
const grab = (name) => src.match(new RegExp(`export function ${name}[\\s\\S]*?\\n}\\n`))[0].replace('export ', '')
const { practiceWindowUrl, openPracticeWindow } = new Function(`${grab('practiceWindowUrl')}${grab('openPracticeWindow')}; return { practiceWindowUrl, openPracticeWindow }`)()

test('practice window URL names the system', () => {
  assert.equal(practiceWindowUrl('abc'), '/training.html?system=abc')
})

test('opens one named, screen-sized popup per system', () => {
  const calls = []
  const fake = (...a) => { calls.push(a); return { focus() {} } }
  openPracticeWindow('crm', fake, { availWidth: 2560, availHeight: 1400 })
  assert.deepEqual(calls[0], ['/training.html?system=crm', 'wcs-practice-crm', 'popup=yes,left=0,top=0,width=2560,height=1400'])
})

test('returns null when the browser blocks it (caller falls back to this screen)', () => {
  assert.equal(openPracticeWindow('abc', () => null, {}), null)
})

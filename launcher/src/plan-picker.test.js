// abc-scraper.js is a sandboxed preload, so its pure helpers can't be imported.
// Pull the plan-name parser out of the source and test that instead.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')

const src = fs.readFileSync(path.join(__dirname, 'abc-scraper.js'), 'utf8')
const grab = (re) => re.exec(src)[0]
const code = [
  grab(/const PLAN_MAIN_TYPES = [^\n]*\n/),
  grab(/function parsePlanName\([\s\S]*?\r?\n}\r?\n/),
  grab(/function termSortKey\([\s\S]*?\r?\n}\r?\n/),
  grab(/function planChoices\([\s\S]*?\r?\n}\r?\n/),
  grab(/function pickerDay\([\s\S]*?(?=function eaeDoc\()/),
].join('\n')
const launcher = new Function(code + 'return { parsePlanName, planChoices, termSortKey, pickerDay, pickerRuleLive, pickerTab, pickerTypes, pickerTabLabel, pickerFilter, pickerHasCategories, pickerCategoryLive, pickerPlanKey, pickerCategorize, pickerOrder, pickerPlans }')()
const { parsePlanName, planChoices, pickerTypes, pickerTabLabel, pickerFilter, pickerDay, pickerPlans, pickerOrder } = launcher

// Salem's live plan list, 2026-11-17.
const SALEM = [
  '.PT - NON-MEMBER PARTICIPANT',
  '0. SAMEDAYSALE - Family - 1 Year - ACH', '0. SAMEDAYSALE - Family - 1 Year - CC',
  '0. SAMEDAYSALE - Family - Month to Month - ACH', '0. SAMEDAYSALE - Family - Month to Month - CC',
  '0. SAMEDAYSALE - Single - 1 Year - ACH', '0. SAMEDAYSALE - Single - 1 Year - CC',
  '0. SAMEDAYSALE - Single - Month to Month - ACH', '0. SAMEDAYSALE - Single - Month to Month - CC',
  '0. SAMEDAYSALE - Youth - 1 Year - ACH', '0. SAMEDAYSALE - Youth - 1 Year - CC',
  '0. SAMEDAYSALE - Youth - Month to Month - ACH', '0. SAMEDAYSALE - Youth - Month to Month - CC',
  '1. Single - 1 Year - ACH', '1. Single - 1 Year - CC', '1. Single - Month to Month - ACH', '1. Single - Month to Month - CC',
  '2. Family - 1 Year - ACH', '2. Family - 1 Year - CC', '2. Family - Month to Month - ACH', '2. Family - Month to Month - CC',
  '3. Youth - 1 Year - ACH', '3. Youth - 1 Year - CC', '3. Youth - Month to Month - ACH', '3. Youth - Month to Month - CC',
  '4. Active and Fit - All Access - ACH', '4. Active and Fit - All Access - CC', '4. Active and Fit - Limited',
  '5. Insurance - All Access - ACH', '5. Insurance - All Access - CC', '5. Insurance - Limited',
  '7. PIF Single - 1 Month', '7. PIF Single - 12 Months', '7. PIF Single - 3 Months', '7. PIF Single - 6 Months',
  '7. PIF Youth - 1 Month', '7. PIF Youth - 12 Months', '7. PIF Youth - 3 Months', '7. PIF Youth - 6 Months',
  '8. Family - Donation', '8. Single - Donation', '9. Gympass - Wellhub',
  'Z - CORP. PAID - NO ABC BILLING', 'Z - STAFF',
]
const plans = SALEM.map((n, i) => Object.assign(parsePlanName(n), { id: 'p' + i }))

test('splits a standard plan into type, term and pay', () => {
  const p = parsePlanName('1. Single - 1 Year - ACH')
  assert.deepEqual([p.group, p.term, p.pay, p.sameDay], ['Single', '1 Year', 'ACH', false])
  const q = parsePlanName('2. Family - Month to Month - CC')
  assert.deepEqual([q.group, q.term, q.pay], ['Family', 'Month to Month', 'CC'])
})

test('same day sale plans are flagged, not a separate type', () => {
  const p = parsePlanName('0. SAMEDAYSALE - Youth - Month to Month - CC')
  assert.deepEqual([p.sameDay, p.group, p.term, p.pay], [true, 'Youth', 'Month to Month', 'CC'])
})

test('plans without CC/ACH have no pay method', () => {
  assert.equal(parsePlanName('4. Active and Fit - Limited').pay, '')
  assert.equal(parsePlanName('7. PIF Single - 3 Months').pay, '')
  assert.equal(parsePlanName('7. PIF Single - 3 Months').group, 'PIF Single')
})

test('donations group together', () => {
  const p = parsePlanName('8. Single - Donation')
  assert.deepEqual([p.group, p.term], ['Donation', 'Single'])
})

test('one-off plans fall under Other, listed by name', () => {
  assert.deepEqual(['9. Gympass - Wellhub', 'Z - STAFF', 'Z - CORP. PAID - NO ABC BILLING', '.PT - NON-MEMBER PARTICIPANT'].map(n => {
    const p = parsePlanName(n)
    return p.group + ': ' + p.term
  }), ['Other: Gympass - Wellhub', 'Other: STAFF', 'Other: CORP. PAID - NO ABC BILLING', 'Other: PT - NON-MEMBER PARTICIPANT'])
})

test('a promo type that bills by card or bank gets its own tab', () => {
  const p = parsePlanName('6. 27c to Join - Single - 1 Year - CC')
  assert.deepEqual([p.group, p.term, p.pay, p.sameDay], ['27c to Join', 'Single - 1 Year', 'CC', false])
  const q = parsePlanName('6. 27c to Join - Family - Month to Month - ACH')
  assert.deepEqual([q.group, q.term, q.pay], ['27c to Join', 'Family - Month to Month', 'ACH'])
  const withPromo = SALEM.slice(0, 30).concat(['6. 27c to Join - Single - 1 Year - ACH', '6. 27c to Join - Single - 1 Year - CC'], SALEM.slice(30))
    .map(n => parsePlanName(n)).filter(p => !p.sameDay)
  assert.deepEqual(planChoices(withPromo, 'group'),
    ['Single', 'Family', 'Youth', 'Active and Fit', 'Insurance', '27c to Join', 'PIF Single', 'PIF Youth', 'Donation', 'Other'])
})

test('type step keeps ABC order with Other last', () => {
  const regular = plans.filter(p => !p.sameDay)
  assert.deepEqual(planChoices(regular, 'group'),
    ['Single', 'Family', 'Youth', 'Active and Fit', 'Insurance', 'PIF Single', 'PIF Youth', 'Donation', 'Other'])
  assert.deepEqual(planChoices(plans.filter(p => p.sameDay), 'group'), ['Family', 'Single', 'Youth'])
})

test('terms sort by length, then ABC order', () => {
  assert.deepEqual(planChoices(plans.filter(p => p.group === 'Single' && !p.sameDay), 'term'), ['1 Year', 'Month to Month'])
  assert.deepEqual(planChoices(plans.filter(p => p.group === 'PIF Youth'), 'term'), ['1 Month', '3 Months', '6 Months', '12 Months'])
})

test('card is offered before bank', () => {
  assert.deepEqual(planChoices(plans.filter(p => p.group === 'Single' && p.term === '1 Year' && !p.sameDay), 'pay'), ['CC', 'ACH'])
})

test('every plan is reachable by a unique path', () => {
  const seen = new Set()
  for (const p of plans) {
    const key = [p.sameDay, p.group, p.term, p.pay].join('|')
    assert.ok(!seen.has(key), 'duplicate path ' + key)
    seen.add(key)
  }
})

test('access-level plan types are real plan types', () => {
  const groups = eval(/const ACCESS_LEVEL_GROUPS = (\[[^\n]*\])/.exec(src)[1])
  const main = eval(/const PLAN_MAIN_TYPES = (\[[^\n]*\])/.exec(src)[1])
  for (const g of groups) assert.ok(main.includes(g), g)
  assert.deepEqual(planChoices(plans.filter(p => p.group === 'Active and Fit'), 'term'), ['All Access', 'Limited'])
})

// --- Settings from Admin > WCS ABC Plan Picker ------------------------------

const PROMO = ['6. 27c to Join - Single - 1 Year - ACH', '6. 27c to Join - Single - 1 Year - CC', '6. 27c to Join - Family - 1 Year - CC']
const withPromo = SALEM.concat(PROMO)
const parseAll = (cfg) => withPromo.map((n, i) => Object.assign(parsePlanName(n, pickerTypes(cfg)), { id: 'p' + i }))
const tabsOn = (cfg, day) => planChoices(pickerFilter(parseAll(cfg), cfg, day).filter(p => !p.sameDay), 'group', pickerTypes(cfg))

test('no settings: same tabs as before', () => {
  assert.deepEqual(tabsOn(null, '2026-12-18'),
    ['Single', 'Family', 'Youth', 'Active and Fit', 'Insurance', 'PIF Single', 'PIF Youth', 'Donation', '27c to Join', 'Other'])
})

test('tab order, names and an added type follow the settings', () => {
  const cfg = { tabs: [{ name: '27c to Join', label: '27¢ to Join!' }, { name: 'Single' }, { name: 'Gympass' }] }
  const tabs = tabsOn(cfg, '2026-12-18')
  assert.deepEqual(tabs.slice(0, 3), ['27c to Join', 'Single', 'Gympass'])
  assert.equal(tabs[tabs.length - 1], 'Other')
  assert.equal(pickerTabLabel(cfg, '27c to Join'), '27¢ to Join!')
  assert.equal(pickerTabLabel(cfg, 'Family'), 'Family')
  // Gympass is a tab now, so it left Other.
  assert.equal(parsePlanName('9. Gympass - Wellhub', pickerTypes(cfg)).group, 'Gympass')
})

test('a tab shows from its start date and is gone on its end date', () => {
  const cfg = { tabs: [{ name: '27c to Join', start: '2026-12-20', end: '2027-01-01' }] }
  assert.ok(!tabsOn(cfg, '2026-12-19').includes('27c to Join'))
  assert.ok(tabsOn(cfg, '2026-12-20').includes('27c to Join'))
  assert.ok(tabsOn(cfg, '2026-12-31').includes('27c to Join'))
  assert.ok(!tabsOn(cfg, '2027-01-01').includes('27c to Join'))
})

test('a hidden tab is gone whatever the date', () => {
  assert.ok(!tabsOn({ tabs: [{ name: 'Donation', hidden: true }] }, '2026-12-18').includes('Donation'))
})

test('plan rules match part of the name and keep their own dates', () => {
  const cfg = { plans: [{ match: '27c to join - family', end: '2026-12-25' }, { match: 'z - staff', hidden: true }] }
  const names = (day) => pickerFilter(parseAll(cfg), cfg, day).map(p => p.name)
  assert.ok(names('2026-12-24').includes('6. 27c to Join - Family - 1 Year - CC'))
  assert.ok(!names('2026-12-25').includes('6. 27c to Join - Family - 1 Year - CC'))
  assert.ok(names('2026-12-25').includes('6. 27c to Join - Single - 1 Year - CC'))
  assert.ok(!names('2026-12-18').includes('Z - STAFF'))
  // A blank rule matches nothing.
  assert.equal(pickerFilter(parseAll({ plans: [{ match: ' ', hidden: true }] }), { plans: [{ match: ' ', hidden: true }] }, '2026-12-18').length, withPromo.length)
})

test('dates are the PC calendar day', () => {
  assert.equal(pickerDay(new Date(2027, 0, 5, 23, 59)), '2027-01-05')
})

test("the portal's copy of the rules matches the launcher's", async () => {
  const portal = await import('../../portal/src/lib/abcPlanPicker.js')
  for (const k of Object.keys(launcher)) {
    assert.equal(String(portal[k]), String(launcher[k]), k + ' differs between abc-scraper.js and portal/src/lib/abcPlanPicker.js')
  }
  const main = eval(/const PLAN_MAIN_TYPES = (\[[^\n]*\])/.exec(src)[1])
  assert.deepEqual(portal.PLAN_MAIN_TYPES, main)
  const seeded = { categories: portal.seedCategories(SALEM) }
  assert.deepEqual(seeded.categories.map(c => c.name),
    ['Single', 'Family', 'Youth', 'Active and Fit', 'Insurance', 'PIF Single', 'PIF Youth', 'Donation'])
  assert.ok(seeded.categories[0].plans.includes('0. SAMEDAYSALE - Single - 1 Year - CC'))
  // Seeded categories give the same tabs as the automatic ones.
  assert.deepEqual(portal.previewTabs(SALEM, seeded, '2026-12-18').regular.map(t => t.group).sort(),
    portal.previewTabs(SALEM, null, '2026-12-18').regular.map(t => t.group).sort())
  const cfg = { tabs: [{ name: '27c to Join', label: '27¢', end: '2027-01-01' }], plans: [{ match: 'staff', hidden: true }] }
  const prev = portal.previewTabs(withPromo, cfg, '2026-12-18')
  assert.equal(prev.regular[0].label, '27¢')
  assert.deepEqual(prev.hidden.map(p => p.name), ['Z - STAFF'])
  assert.deepEqual(portal.previewTabs(withPromo, cfg, '2027-01-01').regular.map(t => t.group).includes('27c to Join'), false)
})

// --- Per-club categories ------------------------------------------------------

const CATS = {
  categories: [
    { name: 'Promo', active: 'dates', start: '2026-12-20', end: '2027-01-01', plans: ['6. 27c to Join - Single - 1 Year - CC', '6. 27c to Join - Family - 1 Year - CC'] },
    { name: 'Memberships', active: 'on', plans: ['1. Single - 1 Year - CC', '1.  single - 1 year - ach', '2. Family - 1 Year - CC'] },
    { name: 'Retired', active: 'off', start: '2020-01-01', plans: ['Z - STAFF'] },
  ],
}
const catTabs = (cfg, day) => {
  const shown = pickerPlans(withPromo.map((n, i) => Object.assign(parsePlanName(n, pickerTypes(cfg)), { id: 'p' + i })), cfg, day)
  return { shown, tabs: planChoices(shown.filter(p => !p.sameDay), 'group', pickerOrder(cfg)) }
}

test('categories replace the name tabs; the rest goes to Other', () => {
  const { shown, tabs } = catTabs(CATS, '2026-12-21')
  assert.deepEqual(tabs, ['Promo', 'Memberships', 'Other'])
  const mem = shown.filter(p => p.group === 'Memberships').map(p => p.name)
  // Matching ignores case and spacing.
  assert.deepEqual(mem.sort(), ['1. Single - 1 Year - ACH', '1. Single - 1 Year - CC', '2. Family - 1 Year - CC'])
  assert.equal(shown.find(p => p.name === '9. Gympass - Wellhub').group, 'Other')
  // Term and payment still come from the name inside a category.
  assert.deepEqual(planChoices(shown.filter(p => p.group === 'Memberships'), 'pay'), ['CC', 'ACH'])
})

test('On ignores dates, Off hides, Scheduled follows the dates', () => {
  assert.ok(!catTabs(CATS, '2026-12-19').tabs.includes('Promo'))
  assert.ok(!catTabs(CATS, '2027-01-01').tabs.includes('Promo'))
  const on = { categories: CATS.categories.map(c => c.name === 'Promo' ? { ...c, active: 'on' } : c) }
  assert.ok(catTabs(on, '2027-06-01').tabs.includes('Promo'))
  // Retired is off: its plan is gone, not moved to Other.
  assert.ok(!catTabs(CATS, '2026-12-21').shown.some(p => p.name === 'Z - STAFF'))
})

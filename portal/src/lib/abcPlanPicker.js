// The WCS ABC plan picker's rules, for Admin > WCS ABC Plans.
//
// A copy of the pure helpers in launcher/src/abc-scraper.js (a sandboxed
// preload, which can't import modules). launcher/src/plan-picker.test.js
// checks the two agree, so change both together.

export const PLAN_MAIN_TYPES = ['Single', 'Family', 'Youth', 'PIF Single', 'PIF Youth', 'Active and Fit', 'Insurance', 'Donation']

// extraTypes: tab names added in Admin > WCS ABC Plan Picker, treated like the
// built-in types (their own tab even without CC/ACH).
export function parsePlanName(name, extraTypes) {
  const raw = String(name || '').replace(/\s+/g, ' ').trim()
  const parts = raw.replace(/^\d+\.\s*/, '').split(/\s+-\s+/).map(p => p.trim()).filter(Boolean)
  const plan = { name: raw, sameDay: false, type: '', term: '', pay: '', group: 'Other' }
  if (!parts.length) return plan
  if (/^(SAMEDAYSALE|SAME DAY SALE)$/i.test(parts[0])) { plan.sameDay = true; parts.shift() }
  const last = (parts[parts.length - 1] || '').toUpperCase()
  if (parts.length > 1 && (last === 'CC' || last === 'ACH')) { plan.pay = last; parts.pop() }
  plan.type = parts.shift() || ''
  plan.term = parts.join(' - ')
  if (/^donation$/i.test(plan.term)) { plan.term = plan.type; plan.type = 'Donation' }
  const main = PLAN_MAIN_TYPES.concat(extraTypes || []).find(t => t.toLowerCase() === plan.type.toLowerCase())
  if (main) {
    plan.group = main
  } else if (plan.pay && plan.term) {
    // A type we don't know that still bills by card or bank is a promo
    // ("6. 27c to Join - Single - 1 Year - CC"): its own tab, no code change.
    plan.group = plan.type
  } else {
    // One-off plans (Gympass, Staff, Corp paid, PT non-member): list by name.
    plan.term = raw.replace(/^[.\dZ]+\.?\s*-?\s*/i, '').trim() || raw
  }
  return plan
}

// "1 Year" before "Month to Month"; PIF "1 Month" < "3 Months" < "12 Months".
export function termSortKey(term) {
  const m = /^(\d+)\s*(year|month)/i.exec(String(term || ''))
  if (!m) return 100000
  return Number(m[1]) * (/year/i.test(m[2]) ? 12 : 1)
}

// The choices left at a step: distinct values of `key` among `plans`, in a
// sensible order (Type: ABC's own numbering, i.e. first appearance; Term:
// length; Pay: card first).
// tabOrder: tab names in the admin's order; tabs it doesn't list follow in
// ABC order, and Other is always last.
export function planChoices(plans, key, tabOrder) {
  const seen = []
  for (const p of plans) if (!seen.includes(p[key])) seen.push(p[key])
  if (key === 'group') {
    const order = (tabOrder || []).map(t => String(t).toLowerCase())
    const rank = (g, i) => g === 'Other' ? 1e9 : (order.includes(g.toLowerCase()) ? order.indexOf(g.toLowerCase()) : 1e6 + i)
    return seen.map((v, i) => ({ v, r: rank(v, i) })).sort((a, b) => a.r - b.r).map(x => x.v)
  }
  if (key === 'term') {
    return seen.map((v, i) => ({ v, i })).sort((a, b) => (termSortKey(a.v) - termSortKey(b.v)) || (a.i - b.i)).map(x => x.v)
  }
  if (key === 'pay') return seen.sort((a, b) => ['CC', 'ACH', ''].indexOf(a) - ['CC', 'ACH', ''].indexOf(b))
  return seen
}

// --- Plan picker settings (Admin > WCS ABC Plan Picker) ---------------------
// cfg = { tabs: [{ name, label, hidden, start, end }], plans: [{ match, hidden,
// start, end }] }, or null for the built-in rules. Dates are YYYY-MM-DD on this
// PC's calendar: shown from `start`, gone from `end` (the "remove on" day).
export function pickerDay(date) {
  const d = date || new Date()
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

export function pickerRuleLive(rule, day) {
  if (!rule || rule.hidden) return false
  if (rule.start && day < rule.start) return false
  if (rule.end && day >= rule.end) return false
  return true
}

export function pickerTab(cfg, group) {
  const g = String(group || '').toLowerCase()
  return ((cfg && cfg.tabs) || []).find(t => t && String(t.name || '').toLowerCase() === g) || null
}

// Tab names the admin added, for parsePlanName.
export function pickerTypes(cfg) {
  return ((cfg && cfg.tabs) || []).map(t => t && String(t.name || '').trim()).filter(Boolean)
}

export function pickerTabLabel(cfg, group) {
  const tab = pickerTab(cfg, group)
  return (tab && String(tab.label || '').trim()) || group
}

// Categories (Admin > WCS ABC Plans, per club): when a club has them, they
// replace the tabs guessed from plan names. cfg.categories = [{ name, active:
// 'on' | 'off' | 'dates', start, end, plans: [plan name, ...] }], in tab order.
// A plan in no category goes to Other; a category that is off (or outside its
// dates) takes its plans away. Term and payment still come from the name.
export function pickerHasCategories(cfg) {
  return !!(cfg && Array.isArray(cfg.categories) && cfg.categories.length)
}

export function pickerCategoryLive(cat, day) {
  if (!cat || cat.active === 'off') return false
  if (cat.active === 'on') return true
  return pickerRuleLive({ start: cat.start, end: cat.end }, day)
}

export function pickerPlanKey(name) {
  return String(name || '').replace(/\s+/g, ' ').trim().toLowerCase()
}

export function pickerCategorize(plans, cfg, day) {
  const byPlan = new Map()
  for (const cat of cfg.categories) {
    for (const n of cat.plans || []) if (!byPlan.has(pickerPlanKey(n))) byPlan.set(pickerPlanKey(n), cat)
  }
  const out = []
  for (const p of plans) {
    const cat = byPlan.get(pickerPlanKey(p.name))
    if (!cat) out.push(Object.assign({}, p, { group: 'Other' }))
    else if (pickerCategoryLive(cat, day)) out.push(Object.assign({}, p, { group: cat.name }))
  }
  return out
}

// Tab names in order: the club's categories, else the admin's tab list.
export function pickerOrder(cfg) {
  return pickerHasCategories(cfg) ? cfg.categories.map(c => c.name) : pickerTypes(cfg)
}

// Plans staff can pick today, each in its tab.
export function pickerPlans(plans, cfg, day) {
  return pickerHasCategories(cfg) ? pickerCategorize(plans, cfg, day) : pickerFilter(plans, cfg, day)
}

// Plans staff can pick today: a plan goes when its tab, or any plan rule whose
// text is in its name, is hidden or outside its dates.
export function pickerFilter(plans, cfg, day) {
  if (!cfg) return plans
  const rules = (cfg.plans || []).filter(r => r && String(r.match || '').trim())
  return plans.filter(p => {
    const tab = pickerTab(cfg, p.group)
    if (tab && !pickerRuleLive(tab, day)) return false
    const name = String(p.name || '').toLowerCase()
    return rules.every(r => !name.includes(String(r.match).trim().toLowerCase()) || pickerRuleLive(r, day))
  })
}


// Plan types whose second step is an access level, not a length (Justin).
export const ACCESS_LEVEL_GROUPS = ['Active and Fit', 'Insurance']

// --- Portal only (not in the launcher) ---------------------------------------

// What staff see on `day`: the tabs in picker order, each with its plans, for
// normal sales and for Same Day Sale. Plans not shown are listed apart.
export function previewTabs(names, cfg, day) {
  const all = names.map((n, i) => Object.assign(parsePlanName(n, pickerTypes(cfg)), { id: 'p' + i }))
  const shown = pickerPlans(all, cfg, day)
  const shownIds = new Set(shown.map(p => p.id))
  const order = pickerOrder(cfg)
  const tabsFor = (pool) => planChoices(pool, 'group', order).map(group => ({
    group,
    label: pickerTabLabel(cfg, group),
    plans: pool.filter(p => p.group === group),
  }))
  return {
    regular: tabsFor(shown.filter(p => !p.sameDay)),
    sameDay: tabsFor(shown.filter(p => p.sameDay)),
    hidden: all.filter(p => !shownIds.has(p.id)),
  }
}

// Starting categories for a club: today's automatic tabs (from plan names),
// each with its plans. Plans that would land in Other stay unsorted.
export function seedCategories(names) {
  const parsed = names.map(n => parsePlanName(n))
  // Regular plans set the order; Same Day Sale plans join their type.
  const groups = planChoices(parsed.filter(p => !p.sameDay), 'group')
  for (const g of planChoices(parsed, 'group')) if (!groups.includes(g)) groups.splice(groups.indexOf('Other') < 0 ? groups.length : groups.indexOf('Other'), 0, g)
  return groups.filter(g => g !== 'Other').map(group => ({
    name: group,
    active: 'on',
    start: null,
    end: null,
    plans: parsed.filter(p => p.group === group).map(p => p.name),
  }))
}

'use strict'

// Compensation package templates, one per position type.
//
// HR > (pick a person) > Compensation package starts from one of these. Each
// line item is the company's standard term for that position:
//
//   locked   : true  -> shown as fixed; a manager clicks "Unlock" to change it
//                       for this one person.
//   included : true  -> on the package by default. false = "not applied": the
//                       line is there, ready to switch on, but off to start.
//   required : true  -> cannot be left off.
//   base     : true  -> base pay (hourly or salary). A package needs at least
//                       one base line switched on.
//   minWage  : true  -> starts at the Oregon minimum wage for the club and the
//                       effective date, and warns (but allows) going below it.
//
// type decides how the amount prints:
//   hourly  -> "$16.80 / hour"         salary  -> "$52,000 / year"
//   flat    -> "$10.00 per <unit>"      percent -> "20% of <unit>"
//   tiered  -> sliding scale: `tiers` [{ from, rate }]. The rate of the highest
//              tier reached in the `period` (a pay period by default) applies
//              to EVERY <unit> in it.
//   text    -> no amount; the details carry the term
//
// Bonuses are not in the templates: every package starts with one bonus slot,
// switched off, that the manager can turn on and fill in (what it is, how it's
// earned, how often it pays), plus "Add another bonus".

const TYPES = ['hourly', 'salary', 'flat', 'percent', 'tiered', 'text']

const EMPLOYMENT_TYPES = ['Part-time', 'Full-time', 'Seasonal', 'Contract']

const BONUS_FREQUENCIES = ['Each pay period', 'Weekly', 'Monthly', 'Quarterly', 'Yearly', 'One-time']

// ---------------------------------------------------------------------------
// Oregon minimum wage (BOLI). Three regions; a new rate takes effect each
// July 1 and is announced by April 30. Add the next row when BOLI announces it.
// ---------------------------------------------------------------------------
const MINIMUM_WAGE_SCHEDULE = [
  { effective: '2025-07-01', portland: 16.30, standard: 15.05, nonurban: 14.05 },
  { effective: '2026-07-01', portland: 16.80, standard: 15.55, nonurban: 14.55 },
]

const REGION_LABELS = { portland: 'Portland metro', standard: 'standard', nonurban: 'nonurban' }

// Clackamas (Sunnyside Rd) and Milwaukie are inside the Portland metro urban
// growth boundary; the rest are in standard counties.
const CLUB_WAGE_REGIONS = {
  salem: 'standard',
  keizer: 'standard',
  eugene: 'standard',
  springfield: 'standard',
  medford: 'standard',
  clackamas: 'portland',
  milwaukie: 'portland',
}

/** { rate, region, regionLabel, effective } for a club on a date (YYYY-MM-DD). */
function minimumWageFor(slug, date) {
  const region = CLUB_WAGE_REGIONS[String(slug || '').toLowerCase()] || 'standard'
  const on = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : new Date().toISOString().slice(0, 10)
  const row = [...MINIMUM_WAGE_SCHEDULE].reverse().find(r => r.effective <= on) || MINIMUM_WAGE_SCHEDULE[0]
  return { rate: row[region], region, regionLabel: REGION_LABELS[region], effective: row.effective }
}

// ---------------------------------------------------------------------------
// Shared lines
// ---------------------------------------------------------------------------
const commission = {
  dayOne: (included) => ({ key: 'day_one_commission', label: 'Day One commission', type: 'flat', amount: 10, unit: 'Day One booked', details: 'Paid each pay period for every Day One you booked in that pay period.', locked: true, included }),
  vip: (included) => ({ key: 'vip_commission', label: 'VIP commission', type: 'flat', amount: 5, unit: 'VIP collected', details: 'Paid each pay period for every VIP referral you collected in that pay period.', locked: true, included }),
  membership: (included) => ({ key: 'membership_commission', label: 'Membership sales commission', type: 'percent', amount: 20, unit: "the first month's dues on each membership sold", details: 'Paid in the pay period the membership is sold, on the first month only. Example: a $60/month membership pays $12.', locked: true, included }),
  drinks: (included) => ({ key: 'pos_drinks_snacks', label: 'Drinks & snacks commission', type: 'percent', amount: 2, unit: 'drink and snack sales', details: 'Paid each pay period on the drinks and snacks you rang in that pay period.', locked: true, included }),
  merch: (included) => ({ key: 'pos_merchandise', label: 'Merchandise commission', type: 'percent', amount: 3, unit: 'merchandise sales', details: 'Paid each pay period on the apparel and gear you rang in that pay period.', locked: true, included }),
  supplements: (included) => ({ key: 'pos_supplements', label: 'Supplements commission', type: 'percent', amount: 4, unit: 'supplement sales', details: 'Paid each pay period on the supplements you rang in that pay period.', locked: true, included }),
  ptSales: (included) => ({ key: 'pt_sales_commission', label: 'Personal training sales commission', type: 'percent', amount: 4, unit: 'package value', details: 'Paid in the pay period each personal training package is sold.', locked: true, included }),
}

const hourlyWage = (overrides = {}) => ({
  key: 'hourly_wage', label: 'Hourly wage', type: 'hourly', amount: null, unit: '',
  details: 'Paid for all hours worked.', locked: false, included: true, required: true, base: true, minWage: true,
  ...overrides,
})

const TEMPLATES = [
  {
    key: 'front_desk',
    label: 'Front Desk & Membership',
    defaultTitle: 'Front Desk Associate',
    defaultEmploymentType: 'Part-time',
    items: [
      hourlyWage(),
      commission.dayOne(true),
      commission.vip(true),
      commission.membership(true),
      commission.drinks(true),
      commission.merch(true),
      commission.supplements(true),
    ],
  },
  {
    key: 'personal_trainer',
    label: 'Personal Trainer',
    defaultTitle: 'Personal Trainer',
    defaultEmploymentType: 'Part-time',
    items: [
      hourlyWage({
        key: 'consult_wage', label: 'Consult / non-session wage',
        details: 'Paid for consults, floor shifts, meetings and trainings: any time not spent in a paid session.',
        locked: true,
      }),
      { key: 'session_rate', label: '1-on-1 session (60 min)', type: 'flat', amount: null, unit: 'session delivered', details: 'Paid each pay period for every 60-minute session completed in that pay period.', locked: false, included: false },
      { key: 'session_30_rate', label: '1-on-1 session (30 min)', type: 'flat', amount: null, unit: '30-minute session delivered', details: 'Paid each pay period for every 30-minute session completed in that pay period.', locked: false, included: false },
      { key: 'partner_rate', label: 'Partner training', type: 'flat', amount: null, unit: 'partner session delivered', details: 'Paid each pay period for every partner session (two clients) completed in that pay period. Per session, not per client.', locked: false, included: false },
      { key: 'small_group_rate', label: 'Small group training', type: 'flat', amount: null, unit: 'small group session delivered', details: 'Paid each pay period for every small group session completed in that pay period. Per session, not per client.', locked: false, included: false },
      {
        key: 'session_scale', label: 'Session sliding scale', type: 'tiered', amount: null,
        unit: 'session', period: 'pay period',
        tiers: [{ from: 1, rate: null }, { from: 10, rate: null }, { from: 20, rate: null }],
        details: 'The rate for the highest tier you reach in a pay period applies to every session you completed in that pay period.',
        locked: false, included: false,
      },
      commission.ptSales(false),
    ],
  },
  {
    key: 'manager',
    label: 'Manager',
    defaultTitle: 'General Manager',
    defaultEmploymentType: 'Full-time',
    items: [
      { key: 'base_salary', label: 'Base salary', type: 'salary', amount: null, unit: '', details: 'Paid bi-weekly. Salaried, exempt position.', locked: false, included: true, base: true },
      hourlyWage({ details: 'Paid for all hours worked, if this role is hourly instead of salaried.', included: false, required: false }),
      commission.ptSales(false),
      commission.membership(false),
      commission.dayOne(false),
      commission.vip(false),
      commission.drinks(false),
      commission.merch(false),
      commission.supplements(false),
    ],
  },
  {
    key: 'standard',
    label: 'Standard Employee',
    defaultTitle: 'Team Member',
    defaultEmploymentType: 'Part-time',
    items: [hourlyWage()],
  },
  {
    key: 'group_x',
    label: 'Group X Instructor',
    defaultTitle: 'Group Fitness Instructor',
    defaultEmploymentType: 'Part-time',
    items: [
      { key: 'class_rate', label: 'Class rate', type: 'flat', amount: null, unit: 'class taught', details: 'Paid each pay period for every scheduled class you taught in that pay period.', locked: false, included: true, base: true },
      { key: 'sub_rate', label: 'Sub class rate', type: 'flat', amount: null, unit: 'class subbed', details: 'Paid each pay period for every class you covered in that pay period.', locked: false, included: false },
      hourlyWage({ key: 'meeting_wage', label: 'Meetings & training wage', details: 'Paid for required meetings and certifications.', included: false, required: false, base: false, locked: true }),
    ],
  },
]

// Printed under the bonuses. Editable per package.
const DEFAULT_TERMS = 'This summary describes your compensation as of the effective date. It is not a contract of '
  + 'employment for any set period; employment with West Coast Strength is at will. Commission and bonus '
  + 'terms may be updated with written notice. Questions? Talk to your manager.'

function getTemplate(key) {
  return TEMPLATES.find(t => t.key === key) || null
}

module.exports = {
  TEMPLATES, TYPES, EMPLOYMENT_TYPES, BONUS_FREQUENCIES, DEFAULT_TERMS,
  MINIMUM_WAGE_SCHEDULE, CLUB_WAGE_REGIONS, minimumWageFor, getTemplate,
}

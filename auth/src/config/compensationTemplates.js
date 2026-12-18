'use strict'

// Compensation package templates, one per position type.
//
// HR > (pick a person) > Compensation package starts from one of these. Each
// line item is the company's standard term for that position:
//
//   locked   : true  -> shown as fixed; a manager has to click "Unlock" to
//                       change the amount or wording for this one person.
//   included : true  -> on the package by default; a manager can switch it off
//                       to omit it from this person's package.
//   required : true  -> cannot be omitted (base pay).
//
// type decides how the amount prints on the PDF:
//   hourly  -> "$18.00 / hour"        salary  -> "$52,000 / year"
//   flat    -> "$25.00 per <unit>"     percent -> "10%" (of <unit>)
//   text    -> no amount, the details carry the whole term
//
// `suggestedBonuses` are one-click starters in the Bonuses section. Each has a
// "how it's earned" blurb the manager can rewrite.
//
// THE DOLLAR AMOUNTS AND PERCENTAGES BELOW ARE PLACEHOLDERS. Replace them with
// West Coast Strength's real standard rates before managers start sending
// packages: this file is the only place they live.

const TYPES = ['hourly', 'salary', 'flat', 'percent', 'text']

const EMPLOYMENT_TYPES = ['Part-time', 'Full-time', 'Seasonal', 'Contract']

const MEMBERSHIP_PERK = {
  key: 'employee_membership',
  label: 'Employee membership',
  type: 'text',
  amount: null,
  unit: '',
  details: 'Complimentary membership at all West Coast Strength clubs while employed.',
  locked: true,
  included: true,
}

const TEMPLATES = [
  {
    key: 'front_desk',
    label: 'Front Desk',
    defaultTitle: 'Front Desk Associate',
    defaultEmploymentType: 'Part-time',
    items: [
      { key: 'base_hourly', label: 'Base pay', type: 'hourly', amount: 16.5, unit: '', details: 'Paid for all scheduled hours worked.', locked: true, included: true, required: true },
      { key: 'membership_commission', label: 'Membership sales commission', type: 'flat', amount: 10, unit: 'new membership sold', details: 'Paid on memberships that clear their first payment.', locked: true, included: true },
      { key: 'pos_commission', label: 'Retail / POS commission', type: 'percent', amount: 5, unit: 'retail sales rung in', details: 'Supplements, apparel and drinks.', locked: true, included: true },
      MEMBERSHIP_PERK,
    ],
    suggestedBonuses: [
      { title: 'Monthly sales goal bonus', amount: '$50', frequency: 'Monthly', how_earned: 'Earned when the front desk team hits the club\'s monthly new-membership goal.' },
    ],
  },
  {
    key: 'standard',
    label: 'Standard Employee',
    defaultTitle: 'Team Member',
    defaultEmploymentType: 'Part-time',
    items: [
      { key: 'base_hourly', label: 'Base pay', type: 'hourly', amount: 16, unit: '', details: 'Paid for all scheduled hours worked.', locked: true, included: true, required: true },
      MEMBERSHIP_PERK,
    ],
    suggestedBonuses: [],
  },
  {
    key: 'personal_trainer',
    label: 'Personal Trainer',
    defaultTitle: 'Personal Trainer',
    defaultEmploymentType: 'Part-time',
    items: [
      { key: 'base_hourly', label: 'Floor / non-session pay', type: 'hourly', amount: 16, unit: '', details: 'Paid for scheduled floor shifts, meetings and trainings.', locked: true, included: true, required: true },
      { key: 'session_rate', label: 'Session rate', type: 'flat', amount: 25, unit: 'session delivered', details: 'Paid for each completed 1-on-1 session.', locked: true, included: true },
      { key: 'day_one_rate', label: 'Day One session', type: 'flat', amount: 20, unit: 'Day One delivered', details: 'Paid for each complimentary Day One session delivered.', locked: true, included: true },
      { key: 'pt_commission', label: 'PT sales commission', type: 'percent', amount: 10, unit: 'PT agreements sold', details: 'Paid on the first payment of each new PT agreement you close.', locked: true, included: true },
      MEMBERSHIP_PERK,
    ],
    suggestedBonuses: [
      { title: 'Client retention bonus', amount: '$100', frequency: 'Quarterly', how_earned: 'Earned when 80% or more of your active clients renew during the quarter.' },
    ],
  },
  {
    key: 'manager',
    label: 'Manager',
    defaultTitle: 'General Manager',
    defaultEmploymentType: 'Full-time',
    items: [
      { key: 'base_salary', label: 'Base salary', type: 'salary', amount: 50000, unit: '', details: 'Paid bi-weekly. Salaried, exempt position.', locked: true, included: true, required: true },
      { key: 'membership_commission', label: 'Membership sales commission', type: 'flat', amount: 10, unit: 'new membership you sell', details: 'Paid on memberships that clear their first payment.', locked: true, included: true },
      { key: 'pt_override', label: 'Club PT revenue override', type: 'percent', amount: 2, unit: 'club PT revenue', details: 'Paid monthly on the club\'s collected PT revenue.', locked: true, included: true },
      { key: 'pto', label: 'Paid time off', type: 'text', amount: null, unit: '', details: '80 hours of PTO per year, accrued each pay period.', locked: true, included: true },
      MEMBERSHIP_PERK,
    ],
    suggestedBonuses: [
      { title: 'Club net-gain bonus', amount: '$500', frequency: 'Monthly', how_earned: 'Earned when the club finishes the month with positive net membership gain (adds minus drops).' },
      { title: 'Annual performance bonus', amount: 'Up to $2,000', frequency: 'Annually', how_earned: 'Based on the club hitting its annual revenue and retention targets.' },
    ],
  },
  {
    key: 'group_x',
    label: 'Group X Instructor',
    defaultTitle: 'Group Fitness Instructor',
    defaultEmploymentType: 'Part-time',
    items: [
      { key: 'class_rate', label: 'Class rate', type: 'flat', amount: 30, unit: 'class taught', details: 'Paid for each scheduled class you teach.', locked: true, included: true, required: true },
      { key: 'sub_rate', label: 'Sub class rate', type: 'flat', amount: 30, unit: 'class subbed', details: 'Paid for each class you cover for another instructor.', locked: true, included: true },
      { key: 'meeting_hourly', label: 'Meetings & training', type: 'hourly', amount: 16, unit: '', details: 'Paid for required meetings and certifications we schedule.', locked: true, included: true },
      MEMBERSHIP_PERK,
    ],
    suggestedBonuses: [
      { title: 'Attendance bonus', amount: '$5 per member over 20', frequency: 'Per class', how_earned: 'Earned for every member above 20 checked in to a class you teach.' },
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

module.exports = { TEMPLATES, TYPES, EMPLOYMENT_TYPES, DEFAULT_TERMS, getTemplate }

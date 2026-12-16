// Labels for the practice-call options (keys come from /training/calls/config).
export const OBJECTION_LABELS = {
  random: 'Any', cost: 'Price', time: 'No time', spouse: 'Has to ask their partner', intimidated: 'Intimidated by gyms',
  shopping: 'Shopping other gyms', past_gym: 'Never used their last gym', contract: 'No contracts',
}
export const PERSONALITY_LABELS = {
  random: 'Any', chatty: 'Chatty', skeptical: 'Skeptical', rushed: 'In a rush', price_first: 'Price first', nervous: 'Nervous beginner',
  ex_athlete: 'Ex-athlete', parent: 'Busy parent', polite_maybe: 'Polite but noncommittal', detail: 'Lots of questions',
}
export const DIM_LABEL = (k) => String(k).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())
export const shortType = (label) => String(label || '').replace(/\s*\(.*\)/, '')

// Made-up leads for the Calls tab (never real people).
const FIRST = ['Jordan', 'Taylor', 'Morgan', 'Riley', 'Casey', 'Jamie', 'Alex', 'Avery', 'Quinn', 'Drew', 'Maria', 'Daniel', 'Priya', 'Marcus', 'Elena', 'Tyler', 'Hannah', 'Chris', 'Sofia', 'Brandon']
const LAST = ['Reyes', 'Nguyen', 'Carter', 'Brooks', 'Patel', 'Hayes', 'Bennett', 'Ortiz', 'Foster', 'Kim', 'Sullivan', 'Ramirez', 'Ward', 'Price', 'Coleman']
export const SOURCES = ['Facebook ad', 'Website form', 'Instagram ad', 'Google search', 'Referral', 'Walk-in', 'Free trial pass']
export function randomLead(rand = Math.random) {
  const pick = (a) => a[Math.floor(rand() * a.length)]
  return { first_name: pick(FIRST), last_name: pick(LAST), source: pick(SOURCES) }
}

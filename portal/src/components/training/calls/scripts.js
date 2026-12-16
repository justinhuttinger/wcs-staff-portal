// Call scripts for practice calls. The real ones are the club's GHL Custom
// Values whose names end in "Script" (the same ones the GHL banner shows on a
// live call), read through /training/scripts (getScripts in clubScripts.js). These built-in ones stand in
// when the club has none or GHL can't be reached.

export const BUILTIN = {
  cold_lead: { name: 'New lead call (practice script)', script: "Hi {{contact.first_name}}, this is {{user.first_name}} from West Coast Strength! I saw you reached out about a membership. Do you have a minute?\n\nWhat got you interested in joining a gym right now?\nWhat have you tried before? What would make this time different?\n\nThe best way to see if we're a fit is a quick tour and a free Day One with a coach. I have openings tomorrow at 5:30 or Saturday at 10. Which works better for you?" },
  mid_trial: { name: 'Trial check-in (practice script)', script: "Hi {{contact.first_name}}, it's {{user.first_name}} at West Coast Strength. You're about a week into your trial and I wanted to check in. How's it going so far?\n\nWhat have you enjoyed most? Has anything gotten in the way of coming in?\n\nLet's get your next workout on the calendar so you keep the momentum. Would a morning or an evening be easier this week?" },
  expired_trial: { name: 'Trial winback (practice script)', script: "Hi {{contact.first_name}}, it's {{user.first_name}} from West Coast Strength. Your trial wrapped up a few weeks ago and I wanted to reach out. No pressure at all. Life gets busy!\n\nWhat got in the way? What would make it easier to get back in?\n\nI'd love to help you restart with a plan that fits your schedule. Can I get you in for a quick session with a coach this week?" },
  new_member: { name: 'New member welcome (practice script)', script: "Hi {{contact.first_name}}, this is {{user.first_name}} from West Coast Strength. Welcome to the club, we're excited to have you!\n\nI'm calling to set up your Day One: an InBody scan, a coached workout and a custom program so you know exactly what to do.\n\nWhat are your main goals? How many days a week can you train?\n\nI have Day One openings Thursday at 6 or Saturday at 9. Which works for you?" },
}

// Which club script fits a call type, by its name.
const FITS = {
  cold_lead: /new ?lead|web ?lead|lead ?call|cold|inquiry|enquiry/,
  mid_trial: /vip|mid ?trial|trial ?check|check ?in/,
  expired_trial: /trial ?end|expired|win ?back|abandon|lapsed/,
  new_member: /new ?member|welcome|onboard|day ?one/,
}

export function pickScript(scripts, callType) {
  const re = FITS[callType]
  const list = scripts || []
  const hit = re && list.find(s => re.test(String(s.name || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')))
  return hit || BUILTIN[callType] || BUILTIN.cold_lead
}

// Fill the merge fields a practice call knows; leave the rest as written.
export function fillScript(text, { lead = '', rep = '', club = '' } = {}) {
  const first = (s) => String(s || '').trim().split(/\s+/)[0] || ''
  const map = {
    'contact.first_name': first(lead) || 'there', 'contact.name': lead || 'there', 'contact.full_name': lead || 'there',
    'user.first_name': first(rep) || 'me', 'user.name': rep || 'me', 'location.name': club || 'West Coast Strength',
  }
  return String(text || '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, k) => (k in map ? map[k] : m))
}

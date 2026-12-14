// Pure helpers for the practice Manual Actions tab (Conversations > Manual
// Actions): the list filters, the "Let's Start" queue and the call scripts the
// club's custom JS shows across the top of the app during a call.
import { fullName } from './crmData.js'

// The pending list, oldest first, filtered like the page's dropdowns and the
// club's workflow chip bar. assignee: 'all' | 'me' | 'none'.
export function pendingActions(actions, { workflow = 'all', assignee = 'all' } = {}) {
  return (actions || [])
    .filter(a => a.status === 'pending')
    .filter(a => workflow === 'all' || a.workflow === workflow)
    .filter(a => assignee === 'all' || (assignee === 'none' ? !a.assigned_to : a.assigned_to === assignee))
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
}

// Workflow chips: every workflow with a pending action, by name, with counts.
export function workflowChips(actions) {
  const n = {}
  for (const a of actions || []) if (a.status === 'pending') n[a.workflow] = (n[a.workflow] || 0) + 1
  return Object.keys(n).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map(w => ({ workflow: w, count: n[w] }))
}

// The next action in a "Let's Start" run: the first id from `i` that is still pending.
export function nextInQueue(actions, queue, i = 0) {
  const byId = Object.fromEntries((actions || []).map(a => [a.id, a]))
  for (let j = i; j < (queue || []).length; j++) if (byId[queue[j]]?.status === 'pending') return { action: byId[queue[j]], index: j }
  return null
}

// Practice call scripts. The real ones are each club's GHL Custom Values,
// matched to the workflow by name ("A. New Lead-Call 1" -> "New Lead Call 1
// Script", then "New Lead Call Script"); these stand in for them.
const SCRIPTS = {
  newleadcall: "Hi {{contact.first_name}}, this is {{user.first_name}} from the club! I saw you reached out about a membership. Do you have a minute? What got you interested in joining a gym right now? Great, the best way to see if we're a fit is a quick tour. I have openings tomorrow at 5:30 or Saturday at 10. Which works better for you?",
  trialendingcall: "Hi {{contact.first_name}}, it's {{user.first_name}} at the club. Your trial pass wraps up in the next couple of days and I wanted to check in. How has it been? What have you enjoyed most? We'd love to keep you training with us. Can I walk you through the membership options when you're in next?",
  vipcall: "Hi {{contact.first_name}}, this is {{user.first_name}} from the club, congrats on your VIP pass! I'm calling to get your first visit on the calendar. Most people start with a Day One session with a coach. Would mornings or evenings be easier for you?",
  abandonedcartcall: "Hi {{contact.first_name}}, it's {{user.first_name}} from the club. I saw you started signing up online but didn't get to finish. Did anything come up, or do you have any questions I can answer? I can finish it with you over the phone right now if you'd like.",
  pastduecall: "Hi {{contact.first_name}}, this is {{user.first_name}} from the club. I'm calling because there's a balance on your account from a payment that didn't go through. It happens! Do you have a minute to update your card with me, or would you rather take care of it at the front desk next visit?",
  checkinworrycall: "Hi {{contact.first_name}}, it's {{user.first_name}} from the club. We haven't seen you in a little while and wanted to check in. Everything okay? Is there anything we can do to help you get back on track, like a session with a coach or a class that fits your schedule?",
}
const squash = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '')

// "A. New Lead-Call 1" -> lookup keys, most specific first (same rule as the
// server's call-script route).
export function scriptKeys(workflow) {
  const base = squash(String(workflow || '').replace(/^[A-Z]\.\s*/, ''))
  return [base, base.replace(/\d+$/, '')]
}

export function callScript(workflow, contact, user) {
  const key = scriptKeys(workflow).find(k => SCRIPTS[k])
  if (!key) return null
  return SCRIPTS[key]
    .replaceAll('{{contact.first_name}}', contact?.first_name || 'there')
    .replaceAll('{{user.first_name}}', String(user?.name || '').split(' ')[0] || 'me')
}

export const contactLabel = (c) => fullName(c) || c?.phone || '-'

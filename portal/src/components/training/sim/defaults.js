// Starter Snippets and Trigger Links for the practice CRM, in the club's
// voice. Placeholders use GHL's merge-field style and are filled in when a
// snippet is inserted. Links point at example.com (the repo is public).
export const DEFAULT_SNIPPETS = [
  { id: 'snip-tour', name: 'Tour invite', kind: 'text', body: 'Hi {{contact.first_name}}, this is {{user.first_name}} at the gym! Want to come in for a free tour this week? What day works best for you?' },
  { id: 'snip-missed', name: 'Missed call', kind: 'text', body: 'Hi {{contact.first_name}}, sorry I missed you! This is {{user.first_name}} from the gym. When is a good time to call you back?' },
  { id: 'snip-dayone', name: 'Day One reminder', kind: 'text', body: 'Hi {{contact.first_name}}! Just a reminder about your Day One session. Bring water and comfy shoes. See you soon!' },
  { id: 'snip-hours', name: 'Club hours', kind: 'text', body: 'We are open 5 AM to 10 PM on weekdays and 7 AM to 7 PM on weekends. Anything else I can help with?' },
  { id: 'snip-pastdue', name: 'Past due follow up', kind: 'text', body: 'Hi {{contact.first_name}}, this is {{user.first_name}} at the gym. Your account has a balance due. Can you stop by the front desk or give us a call to update your card?' },
].map(s => ({ ...s, updated_at: null }))

export const DEFAULT_TRIGGER_LINKS = [
  { id: 'tl-tour', name: 'Book a Tour', url: 'https://example.com/book-a-tour', clicks: 41 },
  { id: 'tl-join', name: 'Join Online', url: 'https://example.com/join', clicks: 27 },
  { id: 'tl-schedule', name: 'Class Schedule', url: 'https://example.com/schedule', clicks: 63 },
  { id: 'tl-review', name: 'Leave a Review', url: 'https://example.com/review', clicks: 12 },
]

// Fill {{contact.first_name}} / {{user.first_name}} style fields.
export function fillMergeFields(text, contact, user) {
  const vals = {
    'contact.first_name': contact?.first_name, 'contact.last_name': contact?.last_name,
    'contact.name': [contact?.first_name, contact?.last_name].filter(Boolean).join(' '),
    'user.first_name': user?.first_name, 'user.name': user?.name,
  }
  return String(text || '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, k) => (vals[k] ? String(vals[k]) : m))
}

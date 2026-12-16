// auth/src/services/training/sandbox.js
// Seeds for free-play practice environments (Training tile -> GHL / ABC).
// Not graded, not stored: the browser gets a fresh world and plays in it.
// All people invented by world.js; product names come from the live catalog.

const CRM_SANDBOX = {
  contacts: [
    { ref: 'lead1', tags: ['web lead'] },
    { ref: 'lead2', tags: ['web lead', 'facebook'] },
    { ref: 'trial', tags: ['vip pass'] },
    { ref: 'tour', tags: ['tour booked'] },
    { ref: 'member1', tags: ['member'] },
    { ref: 'member2', tags: ['member', 'day one'] },
    { ref: 'cold', tags: ['web lead'] },
    { ref: 'winback', tags: ['cancelled'] },
  ],
  extra_contacts: 250,
  auto_opportunities: 40, // tagged leads + 40 background contacts on the pipeline
  appointments: [
    { ref: 'tour', calendar: 'tour', days: 1, time: '17:30' },
    { ref: 'trial', calendar: 'day_one', days: 1, time: '12:00' },
    { ref: 'member2', calendar: 'day_one', days: -2, time: '18:00', status: 'showed' },
  ],
  auto_appointments: 30,
  auto_manual_actions: 22, // tagged leads + 22 background contacts waiting for a call
  conversations: [
    { ref: 'lead1', unread: true, messages: [{ dir: 'in', body: 'Hi! Do you guys have a pool?', minutes_ago: 6 }] },
    { ref: 'lead2', unread: true, messages: [
      { dir: 'out', body: 'Hi! Thanks for reaching out to the club. When is a good time to come see the gym?', minutes_ago: 240 },
      { dir: 'in', body: 'Maybe this weekend? What are your hours Saturday?', minutes_ago: 22 },
    ] },
    { ref: 'trial', unread: false, messages: [
      { dir: 'in', body: 'Loved the workout today, thanks!', minutes_ago: 1440 },
      { dir: 'out', body: 'So glad! See you tomorrow?', minutes_ago: 1400 },
    ] },
    { ref: 'tour', unread: false, messages: [
      { dir: 'out', body: 'You are all set for your tour Thursday at 5:30. See you then!', minutes_ago: 2880 },
      { dir: 'in', body: 'Thanks!', minutes_ago: 2870 },
    ] },
    { ref: 'winback', unread: false, messages: [
      { dir: 'out', body: 'Hey! We miss you at the club. Want to come back in for a free week?', minutes_ago: 10080 },
    ] },
  ],
}

const ABC_SANDBOX = {
  members: [
    { ref: 'smith1', membership_type: 'SINGLE' },
    { ref: 'smith2', membership_type: 'COUPLE', share_last_name_with: 'smith1' },
    { ref: 'late', membership_type: 'SINGLE', status: 'past_due', past_due: 39.99, days_overdue: 3 },
    { ref: 'late2', membership_type: 'PREMIUM', status: 'past_due', past_due: 75, days_overdue: 12 },
    { ref: 'frozen', membership_type: 'SINGLE', status: 'frozen' },
    { ref: 'expired', membership_type: 'STUDENT', status: 'expired' },
    { ref: 'welcome', membership_type: 'PREMIUM', alerts: ['WELCOME'] },
    { ref: 'prospect1', status: 'prospect' },
    { ref: 'prospect2', status: 'prospect' },
    { ref: 'former', membership_type: 'SINGLE', status: 'cancelled' },
  ],
  extra_prospects: 30,
  extra_former: 12,
  feed: 12,
  extra_members: 350,
  products: [
    { ref: 'drink1', category: 'Drinks' },
    { ref: 'drink2', category: 'Drinks' },
    { ref: 'snack1', category: 'Snacks' },
    { ref: 'bar1', category: 'PROTEIN BARS' },
  ],
  shelf: 'all', // the whole live drinks / snacks / bars catalog
  day_checkins: 140, // today's traffic so far (plus the feed)
}

const SANDBOXES = { crm: CRM_SANDBOX, abc: ABC_SANDBOX }

module.exports = { SANDBOXES }

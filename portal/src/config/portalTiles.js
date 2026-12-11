// Catalog of portal tiles that can be granted to a "custom" role member, and
// the reports that can be granted to them. Keep the keys in sync with the
// allow-lists in auth/src/routes/admin.js (CUSTOM_TILE_KEYS / CUSTOM_REPORT_KEYS)
// and with how ToolGrid renders the custom-role layout.
//
// `group` is just for organizing the admin picker (Apps vs Tools).
//
// An entry with `capability: true` is not a tile — it is an extra permission
// that changes what an already-granted tile can DO (editing a schedule, say).
// It appears in the picker so an admin can hand it out, and is skipped by the
// board renderer, which has no tile to draw for it.

export const PORTAL_TILE_CATALOG = [
  // Apps (external services + in-portal Drive)
  { key: 'grow',          label: 'Grow (CRM)',        desc: 'CRM',           group: 'apps' },
  { key: 'abc',           label: 'ABC Financial',     desc: 'Billing',       group: 'apps' },
  { key: 'paychex',       label: 'Paychex',           desc: 'Payroll',       group: 'apps' },
  { key: 'gmail',         label: 'Gmail',             desc: 'Email',         group: 'apps' },
  { key: 'drive',         label: 'Shared Drive',      desc: 'Documents',     group: 'apps' },
  { key: 'insights',      label: 'Insights',          desc: 'ABC',           group: 'apps' },
  { key: 'notifications', label: 'Send Notifications', desc: 'Member App',    group: 'apps' },
  // Tools (in-portal views)
  { key: 'calendar',        label: 'Calendar',         desc: 'Tours & Day Ones', group: 'tools' },
  { key: 'leaderboard',     label: 'Leaderboard',      desc: 'Rankings',      group: 'tools' },
  // HR Docs is intentionally omitted — it is manager-gated and above the
  // custom role's tier, so it can't be granted to a custom member.
  { key: 'helpCenter',      label: 'Help Center',      desc: 'Guides',        group: 'tools' },
  { key: 'ordering',        label: 'Ordering',         desc: 'Vendors',       group: 'tools' },
  { key: 'ticketing',       label: 'Tickets',          desc: 'Submit & Track', group: 'tools' },
  { key: 'trainerAvail',    label: 'D1 Availability',  desc: 'Trainers',      group: 'tools' },
  // Coaching: a trainer's own clients and programs. The API gates on this key
  // (requireTile('coaching')) and scopes clients to the caller.
  { key: 'coaching',        label: 'Coaching',         desc: 'Clients & programs', group: 'tools' },
  // Monthly club memo: read and print your club's memo. The API gates on this key.
  { key: 'memos',           label: 'Memos',            desc: 'Monthly club memo', group: 'tools' },
  // Training simulator: practice missions. The API gates on this key
  // (requireTile('training') in routes/trainingSim.js); seeded for every role.
  { key: 'training',        label: 'Training',         desc: 'Practice missions', group: 'tools' },
  { key: 'reporting',       label: 'Reporting',        desc: 'Reports',       group: 'tools' },
  { key: 'forms',           label: 'Forms',            desc: 'Signups',       group: 'tools' },
  { key: 'quizzes',         label: 'Quiz Funnels',     desc: 'Lead quizzes',  group: 'tools' },
  { key: 'groupX',          label: 'Group X',          desc: 'Classes',       group: 'tools' },
  { key: 'facility',        label: 'Courts & Pool',    desc: 'Schedules',     group: 'tools' },
  // Till is lead-tier and the custom role sits above lead, so a granted member
  // clears the /till/movements gate. The Till REPORT is separate and stays
  // manager+ — this grants logging cash, not seeing anyone's over/short.
  { key: 'till',            label: 'Till',             desc: 'Cash in / out', group: 'tools' },
  // Inventory is lead-tier on the API side too (requireTile('inventory')); the
  // Sales/margin views stay manager+, so a custom member gets restock/adjust.
  { key: 'inventory',       label: 'Inventory',        desc: 'Stock & Costs', group: 'tools' },
  // Receipt logbook: snap + log your own purchase receipts. The API gates on
  // this key (or receipts-accounting) in routes/receipts.js.
  { key: 'receipts',        label: 'Receipts',         desc: 'Receipt logbook', group: 'tools' },
  // The GHL custom value editor: drip SMS copy and call scripts. The API gates
  // on this exact key (requireTile('ghlScripts') in routes/customValues.js).
  { key: 'ghlScripts',      label: 'Workflows & Scripts (GHL)', desc: 'SMS & call scripts', group: 'tools' },
  // Capabilities on the three tiles above. Group X and Courts & Pool both gate
  // their write routes on these exact keys (requireTile in routes/groupX.js and
  // routes/facilitySchedule.js), so without them a granted member can read a
  // schedule but never change it.
  { key: 'groupX:schedule-edit',   label: 'Group X — Edit Schedule',       group: 'tools', capability: true },
  { key: 'groupX:attendance',      label: 'Group X — Log Attendance',      group: 'tools', capability: true },
  { key: 'facility:schedule-edit', label: 'Courts & Pool — Edit Schedule', group: 'tools', capability: true },
  // Bookkeeping view of the receipt logbook: every person's receipts, review,
  // reimburse, void, export. Opens the Receipts tile on its own if needed.
  { key: 'receipts-accounting',    label: 'Receipts — Accounting',         group: 'tools', capability: true },
  // Note: the Marketing Tracker tile is NOT listed here — it is controlled by
  // the marketing add-on toggle (with its own club/type scope), not the custom
  // tile picker, so the tile and its API gate never disagree.
]

export const TILE_BY_KEY = Object.fromEntries(PORTAL_TILE_CATALOG.map(t => [t.key, t]))

// Reports an admin can grant to a custom-role member. The lead-tier reports the
// custom role can already load, plus KPIs and the marketing reports (Meta Ads /
// Google) — these are normally manager/corporate-gated but a custom member who
// is granted them is let through per-report (see requireReportAccess on the
// server). Keep in sync with CUSTOM_REPORT_KEYS in auth/src/routes/admin.js.
// Payroll, Revenue, Operations and Audits remain excluded by design.
export const CUSTOM_REPORT_CATALOG = [
  { key: 'club-health',       label: 'Club Health' },
  { key: 'membership',        label: 'Membership' },
  { key: 'cancels',           label: 'Cancels' },
  { key: 'pt',                label: 'Day One' },
  { key: 'pt-roster',         label: 'PT Roster' },
  { key: 'pt-projections',   label: 'PT Projections' },
  { key: 'nps',               label: 'NPS' },
  { key: 'checkins',          label: 'Check-ins' },
  { key: 'pt-sessions',       label: 'Trainer Load' },
  { key: 'pt-new-clients',    label: 'New Clients' },
  { key: 'session-frequency', label: 'Session Frequency' },
  { key: 'deactivated-pt',    label: 'Deactivated PT' },
  { key: 'pt-health',         label: 'PT Health' },
  { key: 'kpis',              label: 'KPIs' },
  { key: 'training',          label: 'Training' },
  { key: 'meta-ads',          label: 'Meta Ads' },
  { key: 'google-marketing',  label: 'Google' },
  { key: 'email-marketing',   label: 'Email Marketing' },
  { key: 'marketing-engagement', label: 'Marketing Engagement' },
  { key: 'marketing-scoreboard', label: 'Marketing Scoreboard' },
  { key: 'challenge',         label: 'Challenge' },
]

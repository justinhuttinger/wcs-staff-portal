// "What's New" changelog. Entries are shown in the top-bar bell, filtered to the
// people who can actually use the feature via an `audience` tag that mirrors the
// portal's real visibility gates (role tier, tool, or report grant) — so, e.g.,
// a lead who was GRANTED the Till report still sees Till entries, while a lead
// without it does not. No conditions = everyone.
//
// Adding an entry: bump `id` (higher = newer), set `date` (YYYY-MM-DD), write a
// staff-facing `title` + `body` (say what changed and where to find it), and tag
// `audience`. Keep it to things staff can act on — skip internal/dev changes.
//
// audience fields (all optional; an entry shows only if ALL present conditions
// pass):
//   minRole : tier floor — 'lead' | 'manager' | 'corporate' | 'admin'
//   tool    : must have this tool visible — 'inventory' | 'forms' | 'quizzes' | 'admin' |
//             'trainerAvail' | 'coaching' | 'groupX' | 'facility' | 'ghlScripts' | 'marketing:workflows'
//   report  : must be able to see this report key — e.g. 'till', 'pos-sales'

// Role ladder (mirrors ToolGrid.jsx ROLE_LEVELS). Higher = more access.
export const ROLE_LEVELS = {
  front_desk: 0, personal_trainer: 0, team_member: 0,
  lead: 1, custom: 1,
  manager: 2,
  director: 3, corporate: 3, marketing: 3,
  admin: 4,
}

const roleIdx = (role) => ROLE_LEVELS[role] ?? 0

// The report keys a user can see — the same union ReportingView computes:
// the built-in `custom` role's per-person custom_reports, plus every
// `report:<key>` grant in visible_tools (regardless of tier).
function visibleReportKeys({ role, visibleTools, customReports }) {
  const set = new Set(role === 'custom' && Array.isArray(customReports) ? customReports : [])
  for (const k of (visibleTools || [])) {
    if (typeof k === 'string' && k.startsWith('report:')) set.add(k.slice('report:'.length))
  }
  return set
}

// Whether a user can see a given tool tile (mirrors ToolGrid gates).
function canSeeTool(tool, { role, visibleTools }) {
  const idx = roleIdx(role)
  switch (tool) {
    case 'inventory': return (visibleTools || []).includes('inventory')
    case 'forms': return idx >= ROLE_LEVELS.admin || (visibleTools || []).includes('forms')
    case 'quizzes': return idx >= ROLE_LEVELS.admin || (visibleTools || []).includes('quizzes')
    case 'trainerAvail': return (visibleTools || []).includes('trainerAvail')
    case 'coaching': return (visibleTools || []).includes('coaching')
    case 'till': return (visibleTools || []).includes('till')
    case 'groupX': return (visibleTools || []).includes('groupX')
    case 'facility': return (visibleTools || []).includes('facility')
    case 'ghlScripts': return (visibleTools || []).includes('ghlScripts')
    case 'marketing:workflows': return (visibleTools || []).includes('marketing:workflows')
    case 'eventCalendar': return (visibleTools || []).includes('eventCalendar')
    case 'memos': return (visibleTools || []).includes('memos')
    case 'admin': return role === 'admin'
    default: return true
  }
}

// ctx: { role, visibleTools, customReports }
export function canSeeChangelogEntry(entry, ctx) {
  const a = entry.audience || {}
  if (a.minRole && roleIdx(ctx.role) < (ROLE_LEVELS[a.minRole] ?? 99)) return false
  if (a.tool && !canSeeTool(a.tool, ctx)) return false
  if (a.report && !visibleReportKeys(ctx).has(a.report)) return false
  return true
}

// Entries the user can see, newest first.
export function visibleChangelog(ctx) {
  return CHANGELOG
    .filter(e => canSeeChangelogEntry(e, ctx))
    .sort((a, b) => b.id - a.id)
}

export const CHANGELOG = [
  {
    id: 26, date: '2026-12-09',
    title: 'Trainer Availability: a booking link for each trainer',
    body: "Each trainer in Trainer Availability now has their own Day One booking link, like book.westcoaststrength.com/dayone/salem?trainer=jane-doe. It opens the Day One page with that trainer already picked. Tap Copy to text or email it to a new member.",
    audience: { tool: 'trainerAvail' },
  },
  {
    id: 25, date: '2026-10-30',
    title: 'Memos: one monthly memo for your club',
    body: 'New Memos tile under More. Read and print the current memo for your club. Corporate writes the company section each month, then managers at each club add their notes and publish, choosing when it shows and until when.',
    audience: { tool: 'memos' },
  },
  {
    id: 24, date: '2026-10-19',
    title: 'Coaching: build programs and coach clients in the member app',
    body: 'New Coaching tile. Add a member as your client and they get a Training tab in the WCS member app. Start them on a template or build a program from scratch, then follow along: the dashboard shows who trained this week, who has gone quiet for 7+ days, the workouts they just finished and who is waiting on a reply. Each client has a profile with their program, every logged set (compared with last time), progress charts, messages, habits, nutrition and your private notes. Trainers see their own clients, managers see their clubs.',
    audience: { tool: 'coaching' },
  },
  {
    id: 23, date: '2026-10-07',
    title: 'Marketing tools each have their own tile',
    body: 'Open the Marketing tile to find Tracker, Needs List, Research, Workflows, Workflows & Scripts, Ads Manager, Forms and Quiz Funnels as separate tiles, so each opens straight to what you need. Workflows & Scripts moved off the main board into Marketing.',
    audience: { tool: 'marketing:workflows' },
  },
  {
    id: 22, date: '2026-10-06',
    title: 'Workflow Maps',
    body: 'New Workflows tab in Marketing. Draw any GHL workflow as a map of triggers, texts, emails, waits, calls and Yes/No branches, then click a step to read or edit its exact copy. Changes save automatically for everyone. Use Present to walk staff through a workflow without risk of editing it, and mark steps as New, Change or Remove to keep a to-do list for GHL.',
    audience: { tool: 'marketing:workflows' },
  },
  {
    id: 21, date: '2026-10-06',
    title: 'Open tools in their own tab',
    body: 'Right-click any tool on the board (Reporting, Calendar, Marketing, Inventory and the rest) and pick Open Link in New Tab to give it a tab of its own. On Reporting you can do the same with the Reports and Analytics switch, so both can stay open side by side. In the desktop app this needs Portal 1.8.3, which installs automatically overnight.',
  },
  {
    id: 20, date: '2026-10-05',
    title: 'Event Calendar',
    body: 'New Event Calendar tile in Tools, under More. Plan your club’s in-person events on a month, week or day calendar, add a description and notes, and comment back and forth with Marketing. Every event you add also shows on the Marketing calendar, and Marketing marks it Approved once they’ve reviewed it.',
    audience: { tool: 'eventCalendar' },
  },
  {
    id: 19, date: '2026-10-05',
    title: 'Day One: First Visit and Total Conversion',
    body: 'Day One sales now show two ways everywhere you see them. First Visit Sales is what the trainer marked Sale on the Day One form (the old Sold / Close Rate). Total Conversion Sales also counts members who said no on the day but bought PT in ABC within 30 days, credited to the Day One trainer. Later buyers show as "Bought Later" in the Day One lists.',
    audience: { minRole: 'manager' },
  },
  {
    id: 18, date: '2026-10-01',
    title: 'Workflows & Scripts (GHL)',
    body: 'Drip Campaigns moved out of Marketing into its own Tools tile, Workflows & Scripts (GHL). Edit each club’s workflow texts and the new call scripts there. Call scripts show across the top of GHL while you are on a call from that workflow. Use the flow filter to jump to a sequence, or pick Call Scripts to see them all.',
    audience: { tool: 'ghlScripts' },
  },
  {
    id: 17, date: '2026-09-25',
    title: 'Quiz Funnels',
    body: 'Marketing has a new Quiz Funnels tile. Build a multi-step lead quiz, turn it on for the clubs you want, and every answer lands in a Google Sheet and that club’s GHL webhook. Each club link can load GHL External Tracking, plus a Meta Pixel and GTM for the quiz.',
    audience: { tool: 'quizzes' },
  },
  {
    id: 16, date: '2026-09-16',
    title: 'Inventory, Ordering, Insights and Send Notifications are in Roles & Permissions',
    body: 'These four tiles used to be fixed by role, so they never showed up in the Roles & Permissions grid or a staff member’s custom overrides. Now they do, and turning one on or off for a role or a person takes effect. Nobody’s access changed: each role starts with exactly what it had. HR Docs and Analytics stay locked to manager and above.',
    audience: { tool: 'admin' },
  },
  {
    id: 15, date: '2026-08-31',
    title: 'Group X and Courts & Pool are now set up per club',
    body: 'Admin now has its own Group X page (Boards & embeds, New class badges, History) and a Courts & Pool page (Boards & embeds, Locations), instead of a second copy of the staff screens. Each has a grid for turning a feature on or off per club. Switching one off hides its tile for that club and makes its public board return a 404 instead of an empty week. Nothing is deleted, and it all comes back if you switch it on again.',
    audience: { tool: 'admin' },
  },
  {
    id: 14, date: '2026-08-31',
    title: 'Courts & Pool schedules are on your home screen',
    body: 'The court and pool schedules have moved out of Admin onto the home board, under Tools. Everyone can see the week and print it. Leads and above can add and cancel bookings. You will only see the clubs you are assigned to, and only the facilities your club actually has.',
    audience: { tool: 'facility' },
  },
  {
    id: 13, date: '2026-08-31',
    title: 'Group X is on your home screen, and prints properly',
    body: 'A new Group X tile under Tools opens the class Scheduler and the class Attendance queue. Everyone can see the schedule and print it, and anyone can log a class headcount. Leads and above can add and cancel classes. Print now prints the real class board, the one on the club TVs, so the sheet and the wall always match: one page, in colour, with no browser date or web address across the top. Turn on Background graphics in the print dialog so the colours come out.',
    audience: { tool: 'groupX' },
  },
  {
    id: 12, date: '2026-08-31',
    title: 'Log cash in and out of the till from the portal',
    body: 'New Till tile: when you pull cash from the drawer for the bank, the safe or a payout, tap it in there instead of ringing the Cash Drop item on the register. Pick Cash OUT or Cash IN, enter the amount, choose a reason, submit. It comes straight off what the drawer should hold at close, so your count reconciles. You can see everything logged at your club over the last week, and take back a mistake you made today with Void — nothing is ever deleted, so a void stays on the record with the reason. Ringing Cash Drop on the register still works, but do one or the other, never both for the same pull.',
    audience: { tool: 'till' },
  },
  {
    id: 11, date: '2026-08-31',
    title: 'Till report: portal cash entries in their own columns',
    body: 'The Till report’s Daily tab now splits drawer pulls by where they were recorded: Drops is the Cash Drop item rung on the ABC register, Out and In are what staff logged in the new Till tile. Both count toward Expected. A day showing an amount in Drops AND in Out turns amber — that is usually one pull recorded twice, which makes the drawer read over by that amount. Click any day to expand it and see each portal entry: amount, reason, who logged it, and any note. Both columns are in the CSV export.',
    audience: { report: 'till' },
  },
  {
    id: 10, date: '2026-07-13',
    title: 'D1 Availability is now grantable per role and per person',
    body: 'D1 Availability now appears in Admin → Roles & Permissions (Tools) and in each person’s permission overrides, so you can grant it to or hide it from anyone. Existing access is unchanged: managers and above have it on by default. People below manager who are granted it can view availability and edit only their own.',
    audience: { tool: 'admin' },
  },
  {
    id: 9, date: '2026-07-10',
    title: 'Anyone on Restock can set reorder levels',
    body: 'Setting reorder levels by category (Inventory → To Order → “Edit reorder levels”) is no longer manager-only — anyone who can use the Restock page can now adjust them.',
    audience: { tool: 'inventory' },
  },
  {
    id: 8, date: '2026-07-10',
    title: 'Filter the To Order list by category',
    body: 'On Inventory → To Order, tap the category pills next to All/Lists to show only the categories you care about. None selected shows everything.',
    audience: { tool: 'inventory' },
  },
  {
    id: 1, date: '2026-07-10',
    title: 'Inventory shopping lists',
    body: 'Build reusable reorder checklists in Inventory → To Order → Lists. Each list shows an item’s current on-hand next to its reorder level so you can see what to restock. Open a list to view it; hit Edit to add or remove items.',
    audience: { tool: 'inventory' },
  },
  {
    id: 2, date: '2026-07-10',
    title: 'Set your own reorder levels',
    body: 'On the Inventory → To Order tab, hit “Edit reorder levels” to set the reorder point for each category, per club, instead of the old fixed thresholds.',
    audience: { tool: 'inventory', minRole: 'manager' },
  },
  {
    id: 3, date: '2026-07-10',
    title: 'POS Sales: Compliance detail',
    body: 'The Compliance tab now shows how many items each club counted on their most recent count day. Click a club to expand a day-by-day view of their restock and count activity.',
    audience: { report: 'pos-sales' },
  },
  {
    id: 4, date: '2026-07-10',
    title: 'Employee Spend now visible to managers',
    body: 'The Employee Spend tab on the POS Sales report is no longer admin-only.',
    audience: { report: 'pos-sales', minRole: 'manager' },
  },
  {
    id: 5, date: '2026-07-10',
    title: 'Till report: newest day first, one club at a time',
    body: 'The Till report now lists the most recent day at the top, and you pick a single club at a time (like the Audits report).',
    audience: { report: 'till' },
  },
  {
    id: 6, date: '2026-07-10',
    title: 'Editable till float',
    body: 'Set each club’s standard drawer float under Admin → Till Float. A change applies from that day forward only, so it won’t affect past days’ variances.',
    audience: { minRole: 'admin' },
  },
  {
    id: 7, date: '2026-07-10',
    title: '“View As” preview',
    body: 'Preview the portal as another role (read-only) to check what each staff type can see. Available in the Admin panel.',
    audience: { minRole: 'admin' },
  },
]

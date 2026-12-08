// Plain-English explanations of each report's filtering logic, surfaced via
// the info icon in the reports header. Keyed by the report `key` used in
// ReportingView.jsx. Adding/editing copy here updates the popover content
// without touching any report component.
//
// Each entry shape:
//   {
//     title:    string — popover heading (defaults to "About this report")
//     sections: [{ heading, body }]  body can be string or array of paragraphs
//     notes:    string[]   optional "good to know" caveats / gotchas
//   }
//
// Guidelines for writing copy:
// - Focus on WHO is in the report and WHO isn't.
// - Explain what each filter actually changes.
// - Skip implementation details (SQL, API endpoints, table names).
// - Aim for one-paragraph-per-section, manager-friendly language.

const REPORT_INFO = {
  childcare: {
    title: 'Childcare',
    sections: [
      {
        heading: 'What this is',
        body: 'Headcounts recorded on the Morning and Evening Childcare Checklists: how many children over 1 year and under 1 year were in the club for each block. It exists to advise future staffing, not to flag anything in the moment.',
      },
      {
        heading: 'Day of week view',
        body: 'This is the planning table. For each weekday and block it shows the average headcount per occurrence, the peak, and how many times that block was actually reported. Staff to the average, sanity-check against the peak, and use the occurrence count to judge how much the average is worth.',
      },
      {
        heading: 'Filters',
        body: 'The date range sets which submissions are included. Location narrows to one club. Only clubs running the childcare checklists appear at all.',
      },
    ],
    notes: [
      'Averages count only blocks that actually reported a number. A skipped checklist is treated as unknown, never as zero, so a missed day cannot drag an average down.',
      'A blank or non-numeric answer is also treated as unknown rather than zero.',
      'If a block is submitted twice for the same day, the latest submission wins and the day is marked as corrected. The counts are never added together.',
      'Days where nothing was submitted do not appear as rows.',
    ],
  },
  'club-health': {
    title: 'Club Health',
    sections: [
      {
        heading: 'What this is',
        body:
          'A snapshot dashboard combining the headline numbers from several other reports — new memberships, VIP appointments, day ones, PT activity — for the date range and location you choose.',
      },
      {
        heading: 'How filters work',
        body: [
          'Date range — counts events that happened on those dates (sign date for memberships, appointment date for VIPs and day ones).',
          'Location — limits to one club, or shows totals across all clubs you have access to.',
        ],
      },
    ],
  },

  membership: {
    title: 'Membership Report',
    sections: [
      {
        heading: 'Who\'s in it',
        body:
          'Members whose membership SIGN DATE falls inside the date range you picked. We use ABC\'s sign_date field — the day the agreement was signed, not the day they first walked in.',
      },
      {
        heading: 'How filters work',
        body: [
          'Date range — sign-date window. Memberships sold before the range or after it don\'t appear.',
          'Location — filtered to one club. Members are matched to a club by ABC\'s club_number.',
          'Search — filters the table only; the chart still reflects everyone in the range.',
        ],
      },
    ],
    notes: [
      'Only ACTIVE members in ABC are counted. Already-cancelled accounts are excluded even if they signed in the window.',
      'VIPs and Day Ones come from GHL appointments, not ABC, so they\'re counted by appointment date.',
    ],
  },

  cancels: {
    title: 'Cancels Report',
    sections: [
      {
        heading: 'Who\'s in it',
        body:
          'Members whose membership cancelled (status went inactive) during the date range. Counts the actual cancel date, not the day notice was given.',
      },
      {
        heading: 'How filters work',
        body: [
          'Date range — looks at the cancel date.',
          'Location — filtered to one club.',
          'Plan type — All shows everything. Membership hides insurance plans. Insurance shows only insurance plans (any "A2" type or "Active and Fit" variant), which are non-dues-paying members.',
        ],
      },
    ],
  },

  pt: {
    title: 'Day One Report',
    sections: [
      {
        heading: 'What this is',
        body:
          'Day-One appointments — your trainer\'s first session with a new client. Sourced from GHL appointments tagged as Day One, not from ABC.',
      },
      {
        heading: 'How filters work',
        body: [
          'Date range — counts Day Ones by their BOOKING date.',
          'Location — filtered to one GHL sub-account.',
        ],
      },
    ],
    notes: [
      'Status counts (Set / Show / Close) come from the GHL custom fields on the contact.',
    ],
  },

  'pt-projections': {
    title: 'PT Projections',
    sections: [
      {
        heading: 'What this is',
        body:
          'A forward look at recurring personal training revenue. For each active PT agreement it shows the next expected draft date and amount, totals the expected revenue per day, and compares the projection to PT revenue actually collected in the period.',
      },
      {
        heading: 'How the numbers split',
        body: [
          'Collected, the PT revenue already drafted in the date range.',
          'Outstanding, recurring drafts still scheduled to hit between today and the end of the range.',
          'Past-due, drafts whose scheduled date has already passed but have not been collected, a sign the payment may have declined or lapsed.',
          'Projected, the sum of collected plus outstanding plus past-due.',
        ],
      },
      {
        heading: 'How filters work',
        body: [
          'Date range, defaults to the current month. Outstanding and past-due are split relative to today.',
          'Location, one club or all clubs you have access to.',
        ],
      },
    ],
    notes: [
      'This is a point-in-time snapshot, refreshed every few minutes.',
      'Projected amounts come from each agreement\'s scheduled draft and may include tax or fees, so treat them as estimates.',
      'Collected dollars are matched to a member, not to a specific draft, so per-member Collected means the member has a training payment in the range.',
      'A member can show as Collected in the detail list while still counting toward Past-due in the summary if their next bill date has not advanced yet, for example a same-day draft or sync lag.',
    ],
  },

  'pt-roster': {
    title: 'PT Roster',
    sections: [
      {
        heading: 'Who\'s in it',
        body:
          'Every PT client currently on the books at a location — both monthly recurring agreements (with sessions remaining) and PIF (paid-in-full) packs with sessions left to burn.',
      },
      {
        heading: 'How filters work',
        body: [
          'Location — pick one club, or All Locations to see every roster at once.',
          'No date filter — this is always a real-time snapshot of who\'s active right now in ABC.',
        ],
      },
    ],
    notes: [
      'Members appear under the trainer they\'re assigned to in ABC. Reassign in ABC and they\'ll move on the next refresh.',
    ],
  },

  checkins: {
    title: 'Check-ins Report',
    sections: [
      {
        heading: 'What this is',
        body:
          'Member check-in counts aggregated by hour, day-of-week, and date — pulled from ABC\'s hourly check-in summaries.',
      },
      {
        heading: 'How filters work',
        body: [
          'Date range — Pacific calendar days. Day boundaries are local club time, not UTC.',
          'Location — one club, or All Locations.',
        ],
      },
      {
        heading: 'What you get',
        body:
          'Total check-ins, peak day, peak hour, busiest/slowest hours, day-of-week breakdown, and a heatmap of hour × day-of-week.',
      },
    ],
  },

  'pt-sessions': {
    title: 'Trainer Load',
    sections: [
      {
        heading: 'Who\'s in it',
        body:
          'Every PT session that was completed or canceled-with-charge during the date range, grouped by trainer.',
      },
      {
        heading: 'How filters work',
        body: [
          'Date range — by session date.',
          'Location — one club, or All Locations (if your role allows it).',
          'Event group — limits to PT only, swim only, stretch only, or all event types.',
          'Status — by default counts Completed + Canceled-Charge; you can change which statuses to include.',
        ],
      },
    ],
  },

  'pt-new-clients': {
    title: 'PT New Clients',
    sections: [
      {
        heading: 'Who\'s in it',
        body:
          'Members who BOUGHT a PT package during the date range — both monthly recurring agreements and PIF (paid in full) packs.',
      },
      {
        heading: 'How filters work',
        body: [
          'Date range — by purchase (sale) date.',
          'Location — one club, or All Locations.',
        ],
      },
      {
        heading: 'New Client vs Resign',
        body:
          'A purchase is a "New Client" if the member had no PT in the prior 90 days. Otherwise it\'s a "Resign" — they had PT recently and are buying again.',
      },
    ],
  },

  'session-frequency': {
    title: 'Session Frequency',
    sections: [
      {
        heading: 'What this is',
        body:
          'Average sessions per active PT client per week. Higher numbers mean clients are using their sessions consistently.',
      },
      {
        heading: 'How filters work',
        body: [
          'Date range — sessions counted in this window.',
          'Location — one club.',
          'Trainer — optionally narrow to one trainer\'s clients.',
        ],
      },
    ],
  },

  'deactivated-pt': {
    title: 'Deactivated PT',
    sections: [
      {
        heading: 'Two flavors of PT churn',
        body: [
          'Deactivated RS — a recurring PT agreement whose status changed to anything other than active during the window (cancelled, expired, terminated, frozen, etc.).',
          'PIF Burned — a member with one or more paid-in-full PT packages whose sessions are now exhausted AND who has no other active PT agreement.',
        ],
      },
      {
        heading: 'How filters work',
        body: [
          'Date range — when the deactivation happened (for RS) or when the last session was used (for PIF Burned).',
          'Location — one club, or All Locations.',
        ],
      },
    ],
    notes: [
      'PIF Burned requires the member to have ZERO sessions left AND no different active PT agreement. So if they\'re still on a monthly PT, they\'re not flagged as burned.',
    ],
  },

  'pt-health': {
    title: 'PT Health',
    sections: [
      {
        heading: 'What this is',
        body:
          'Overview dashboard combining Day Ones, New PT sales, and Deactivated PT into one set of numbers + a per-location breakdown.',
      },
      {
        heading: 'How filters work',
        body: [
          'Date range — applies to all three sub-reports.',
          'Location — one club, or All Locations.',
        ],
      },
      {
        heading: 'Net Clients / Net Revenue',
        body:
          'Net Clients = New PT clients minus Deactivated PT in the window. Net Revenue = New PT revenue minus the value of deactivated agreements.',
      },
    ],
  },

  payroll: {
    title: 'Payroll',
    sections: [
      {
        heading: 'What this is',
        body:
          'Monthly commission totals per employee — both sales commissions (from the CSV ABC emails monthly) and recurring-service commissions (4% of total contract value on PT sales in the month).',
      },
      {
        heading: 'How filters work',
        body: [
          'Month — picks which month\'s commissions to show.',
          'Location — one club.',
        ],
      },
    ],
    notes: [
      'Trainer session counts come from ABC\'s calendar events for the month, not from ABC\'s monthly CSV.',
    ],
  },

  revenue: {
    title: 'Revenue',
    sections: [
      {
        heading: 'What this is',
        body:
          'Dollars collected in ABC, broken out by profit center (dues, PT, drinks, snacks, etc.).',
      },
      {
        heading: 'How filters work',
        body: [
          'Date range — transactions posted on those dates.',
          'Location — one club.',
        ],
      },
    ],
  },

  operations: {
    title: 'Operational Compliance',
    sections: [
      {
        heading: 'What this is',
        body:
          'Operandio checklist completion rates per location for the current period and a comparison against the prior period.',
      },
      {
        heading: 'How filters work',
        body: [
          'Date range — fixed (managed by Operandio\'s reporting cadence); the report uses the active period.',
          'Location — one club, or All Locations.',
        ],
      },
    ],
  },

  compliance: {
    title: 'Operandio',
    sections: [
      {
        heading: 'Three reports, one tile',
        body:
          'Compliance, Training and Audits all come out of Operandio and get looked at in the same conversation, so they share a tile. The switch at the top picks between them; Compliance is what it opens on, because it is the daily number. Audits is scored per club, so selecting it drops the All Locations pill.',
      },
      {
        heading: 'Compliance — what this is',
        body:
          'Every Operandio job at every club, pulled straight from the Operandio API: what got done on time, what was late, what was missed entirely, and who completed each step. Expand any job to see step-by-step detail with names, timestamps, responses, and notes.',
      },
      {
        heading: 'Compliance — statuses',
        body: [
          'On Time — completed before the due time.',
          'Late — completed, but after the due time.',
          'Missed — due time passed and it was never completed.',
          'Skipped — skipped inside Operandio (e.g. the club was closed that day). Counts as completed on time.',
          'In Progress — someone has started it but it is not finished (and not yet due).',
          'Pending — scheduled but not started and not yet due (today\'s and upcoming jobs).',
        ],
      },
      {
        heading: 'Compliance — how filters work',
        body: [
          'Date range — by each job\'s due date (Pacific).',
          'Location — one club, or All Locations.',
          'Data refreshes from Operandio about every 15 minutes.',
        ],
      },
      {
        heading: 'Training — what this is',
        body:
          'Where every member of staff stands on their Operandio training right now: what they have finished, what they have not, when it was due, and when it was handed to them. By Club is the roll-up; By Person is the chase list, and clicking a name opens their courses.',
      },
      {
        heading: 'Training has no date range, on purpose',
        body:
          'Compliance answers "what happened between these dates". Training answers "where do we stand today" — something that went overdue in August is still overdue now and still needs doing, so a date picker would wrongly suggest old misses stop counting.',
      },
      {
        heading: 'Training — statuses',
        body: [
          'Complete — finished, however late it was.',
          'Overdue — the due date has passed and it is not finished. Overdue wins over progress: 71% done and a week late still reads overdue, and the bar shows how far they got.',
          'In Progress — started, not finished, still has time.',
          'Not Started — assigned, untouched, still has time.',
        ],
      },
      {
        heading: 'Training — the three states a person can be in',
        body: [
          'Caught up — nothing overdue. Untouched courses that are not due yet still count as caught up; they have not missed anything.',
          'Behind — at least one assignment past its due date.',
          'Nothing assigned — no training has been given to them at all. This is deliberately NOT counted as caught up, because a club that has never been given a course would otherwise score a perfect 100%.',
        ],
      },
      {
        heading: 'Training — % of Due Work',
        body:
          'Finished assignments against the ones whose due date has passed. Work that is not due yet is left out of both halves, so assigning a course to everybody does not make the number fall on the spot. A club with nothing due shows a dash rather than a score.',
      },
      {
        heading: 'Training — where the assigned date comes from',
        body:
          'Operandio does not report one. It is decoded from the id on the assignment itself, which carries a creation timestamp — checked against live data, where it sits exactly seven days before every due date on the course in use. It is marked with an asterisk wherever it appears because it is derived rather than reported.',
      },

      {
        heading: 'Audits — what this is',
        body:
          'Every Operandio job with "Audit" in its name (PT Audit, Membership Coordinator Audit, ...), roughly one per club per department per month. One row per audit with its most recent score.',
      },
      {
        heading: 'Audits — how it works',
        body: [
          'Audits arrive automatically: when one is submitted in Operandio, its notification email is parsed and the audit appears here.',
          'Location pills — this report is strictly one club at a time; pick the club with the pills under the title.',
          'Click a row to expand the change-over-time chart and every submission, each with a View Report link that opens the full scored breakdown in a new window, printable to PDF.',
          'Audits are infrequent, so the full history always shows (no date range).',
          'Admin → Audits toggles which audits each club does — off audits are hidden from that club\'s view.',
        ],
      },
    ],
    notes: [
      'Experimental report. QA-Cleaning is not an audit — it\'s the hyper-specific job behind the Cleanliness - Quality Assessment KPI and is excluded here. Other scored jobs are collected in the background for future reporting.',
    ],
  },

  'marketing-scoreboard': {
    title: 'Marketing Scoreboard',
    sections: [
      {
        heading: 'What this is',
        body:
          'Leads, carts and joins by day for one month, in two tables that are never blended: Meta (paid Facebook & Instagram) and Organic website. Totals, cost per lead / cart / join, month-end pace and your goals sit under each table.',
      },
      {
        heading: 'How each number is counted',
        body: [
          'Leads: GHL contacts created that day. Meta = Instant Form leads plus website visits from a paid click. Organic = website form fills with no paid click.',
          'Carts: Online Join starts, one per person per day. Meta when the start came from a paid click or the person was a Meta lead in the 90 days before.',
          'Joins: new memberships by start date (primary members; no staff, non-member, childcare). Meta when the member first came in through a Meta ad; Organic when they joined online or first came in through the website. Walk-ins are in neither.',
          'Spend, impressions and link clicks come from Meta, split by club from the campaign name. Sessions come from Google Analytics and leave out paid channels.',
        ],
      },
      {
        heading: 'Pace and goals',
        body: [
          'Month-end pace = the month so far at its daily rate. Goals are set per month and per club (or All) with Edit goals.',
          'CPL turns red when it is over the target CPL.',
        ],
      },
    ],
    notes: [
      'Online Join only started recording ad clicks when the website began passing them to the join page, so Meta carts before then are undercounted.',
    ],
  },

  'meta-ads': {
    title: 'Meta Ads',
    sections: [
      {
        heading: 'What this is',
        body:
          'Facebook + Instagram ad performance — spend, impressions, clicks, leads, and ROAS.',
      },
      {
        heading: 'How filters work',
        body: [
          'Date range — Meta\'s reporting window.',
          'Location — one club (matches the Meta ad account).',
        ],
      },
    ],
  },

  'google-marketing': {
    title: 'Google',
    sections: [
      {
        heading: 'What this is',
        body:
          'Google Business Profile insights (calls, direction requests, profile views) plus Google Analytics website metrics, in one view.',
      },
      {
        heading: 'How filters work',
        body: [
          'Date range — Google\'s reporting window.',
          'Location — one club (matches the GBP profile and GA property).',
        ],
      },
    ],
  },

  challenge: {
    title: 'Challenge',
    sections: [
      {
        heading: 'What this is',
        body:
          'Everyone who bought a Transformation Challenge entry through the GHL payment links: Kick Start ($25), Challenger ($57) and All In ($97). One row per purchase, with the club, plan, phone and email.',
      },
      {
        heading: 'Where it comes from',
        body:
          'GHL Payments, Transactions, at each club. A purchase counts when it succeeded, was not fully refunded, falls inside the season dates, and its product name contains "Transformation Challenge". Failed card attempts are left out. The plan comes from the product name, or the price if the name does not say. Phone numbers come from the GHL contact.',
      },
      {
        heading: 'Seasonal',
        body:
          'An admin turns this report on and off, and sets the season dates, in Admin, Challenge Report. While it is off, it does not appear here.',
      },
    ],
  },
  kpis: {
    title: 'KPIs',
    sections: [
      {
        heading: 'What this is',
        body:
          'An experimental scoreboard that compares club metrics against goals you set per club in the admin panel: trial conversion, day one attachment, VIP collection percentage, speed to lead, operational compliance, and Cancel Tool utilization.',
      },
      {
        heading: 'Operational Compliance',
        body:
          'Average of the daily Operandio overall scores in the selected range, the same math as the Operational Compliance report\'s period summary. Days with no Operandio data are skipped, not counted as zero.',
      },
      {
        heading: 'Cancel Tool Utilization',
        body:
          'Of the members whose cancellation took effect in the range, the share that went through the Cancel Tool (Click2Save before Dec 1, 2026; both count). Each cancelled member is matched to their cancel request, which can be up to 90 days earlier since cancels sit in Pending Cancel until their effective date. Cancels Justin Huttinger finishes in ABC from a Cancel Tool request count as the Cancel Tool. Insurance plans (A2 / Active and Fit) are excluded since those don\'t cancel online. Everyone should be cancelling through the Cancel Tool, so low numbers mean staff are cancelling directly in ABC.',
      },
      {
        heading: 'Cleanliness - Quality Assessment',
        body:
          'QA-Cleaning audits submitted in Operandio by leadership, on an irregular (roughly monthly) cadence per club. Because audits are infrequent, this KPI ignores the date range: the value is each club\'s most recent audit score (averaged when multiple clubs are selected), and the trend plots a point for every submission rather than month buckets. The all-clubs table shows each club\'s latest score and when it was last audited. Expand the tile to see every submission with a View Report link that opens the full scored report in Operandio in a new window (an Operandio login is required to view it).',
      },
      {
        heading: 'How the percentages work',
        body: [
          'Trial Conversion is won trials divided by trials started, the same number shown on the Membership report.',
          'Day One Attachment and VIP Collection Percentage are each divided by new members signed in the selected range.',
        ],
      },
      {
        heading: 'Speed to Lead',
        body:
          'Median minutes from when a Membership-pipeline lead is created to the first human outbound contact (a manually-sent text or a call), counted on a business-hours clock: only time inside staffed lead-response hours (the staffed hours set for each club, 11:00am to 7:30pm Pacific every day by default, adjustable per club in Admin) counts, so an overnight lead contacted first thing in the morning is not penalized. Automated texts are ignored, so this reflects real staff response time. Lower is better; the goal is a maximum number of minutes.',
      },
      {
        heading: 'Trends',
        body:
          'Click any KPI to expand its last six months against the goal line. Months with no data show as gaps, not zeros.',
      },
    ],
    notes: [
      'All-locations view shows actuals only; goals are set per club.',
      'The date range drives every KPI except Cleanliness QA (which always shows the latest audit). Trends only go back as far as synced data exists.',
      'KPIs can be turned off per club in Admin → KPI Goals. An off club is hidden from that KPI in its own view and excluded from the blended number and per-club tables.',
    ],
  },


}

export function getReportInfo(reportKey) {
  if (!reportKey) return null
  return REPORT_INFO[reportKey] || null
}

export default REPORT_INFO

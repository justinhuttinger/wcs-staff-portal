-- Training simulator: eight more practice missions.
--   GHL ('crm'): work the Manual Actions call queue, book a tour, reschedule
--   a tour, mark a no-show.
--   ABC ('abc'): take a past-due payment, freeze, cancel, sell a membership
--   (New Agreement, then Save and Pay in Point Of Sale).
-- Graded by services/training/checks.js. Everyone in these worlds is invented.
-- The membership plan ids match the sample plans in the portal (plans.js).
-- No schema change. Idempotent: `do nothing` keeps later edits to a mission.

insert into public.training_missions (key, system, title, sort, config) values
(
  'crm_manual_calls', 'crm', 'Work your New Lead calls', 11,
  $json${
    "summary": "Two new leads are waiting in Manual Actions. Call both and log what happens.",
    "prompt": "Two new web leads are waiting for a call in Manual Actions. {{lead1.name}} does not pick up. {{lead2.name}} answers and wants a Gym Tour tomorrow at 5:30 PM. Log each call and book the tour.",
    "hints": [
      "Open Conversations, then the Manual Actions tab, and click Let's Start.",
      "When a call ends, use Log call: No Answer for {{lead1.first_name}}, Answer for {{lead2.first_name}}.",
      "Book the tour from Calendars with + New: Gym Tour calendar, tomorrow, 5:30 PM."
    ],
    "seed": {
      "contacts": [
        { "ref": "lead1", "tags": ["web lead"] },
        { "ref": "lead2", "tags": ["web lead"] }
      ],
      "manual_actions": [
        { "ref": "lead1", "workflow": "A. New Lead-Call 1", "minutes_ago": 50 },
        { "ref": "lead2", "workflow": "A. New Lead-Call 1", "minutes_ago": 35 }
      ],
      "extra_contacts": 12
    },
    "checks": [
      { "id": "noans", "type": "call_logged", "ref": "lead1", "outcome": "No Answer", "weight": 25,
        "label": "Logged the missed call", "pass": "No Answer logged, so the workflow can try again later.",
        "fail": "Log the first call as No Answer from the call bar so the call task closes." },
      { "id": "ans", "type": "call_logged", "ref": "lead2", "outcome": "Answer", "weight": 25,
        "label": "Logged the answered call", "pass": "Answer logged for the lead you spoke to.",
        "fail": "Log the second call as Answer from the call bar so the call task closes." },
      { "id": "tour", "type": "appointment_booked", "ref": "lead2", "calendar": "tour", "days": 1, "time": "17:30", "weight": 35,
        "label": "Booked the tour", "pass": "Gym Tour booked for tomorrow at 5:30 PM.",
        "fail": "Book a Gym Tour for tomorrow at 5:30 PM for the lead who answered." },
      { "id": "one", "type": "one_appointment", "ref": "lead2", "calendar": "tour", "weight": 15,
        "label": "One tour only", "pass": "One clean booking.",
        "fail": "They should have exactly one Gym Tour on the calendar." }
    ]
  }$json$
),
(
  'crm_book_tour', 'crm', 'Book a tour from a text', 12,
  $json${
    "summary": "A lead texts asking to see the gym tomorrow evening. Book it and confirm.",
    "prompt": "{{lead.first_name}} texted asking to come see the gym tomorrow at 6 PM. Book a Gym Tour for that time and text them back to confirm.",
    "hints": [
      "Read the text in Conversations first.",
      "In Calendars, click + New. Pick the Gym Tour calendar, the contact, tomorrow and 6:00 PM.",
      "Then reply in Conversations with their name and the day and time."
    ],
    "seed": {
      "contacts": [{ "ref": "lead", "tags": ["web lead"] }],
      "conversations": [{
        "ref": "lead", "unread": true,
        "messages": [{ "dir": "in", "body": "Hi! Could I come check out the gym tomorrow around 6pm?", "minutes_ago": 4 }]
      }],
      "extra_contacts": 10, "auto_appointments": 8
    },
    "checks": [
      { "id": "tour", "type": "appointment_booked", "ref": "lead", "calendar": "tour", "days": 1, "time": "18:00", "weight": 45,
        "label": "Booked the right time", "pass": "Gym Tour booked for tomorrow at 6:00 PM.",
        "fail": "Book a Gym Tour for tomorrow at 6:00 PM, the time they asked for." },
      { "id": "one", "type": "one_appointment", "ref": "lead", "calendar": "tour", "weight": 15,
        "label": "One tour only", "pass": "One clean booking.",
        "fail": "They should have exactly one Gym Tour on the calendar." },
      { "id": "sent", "type": "reply_sent", "ref": "lead", "weight": 20,
        "label": "Texted to confirm", "pass": "You confirmed by text.",
        "fail": "Text them back so they know the tour is booked." },
      { "id": "name", "type": "reply_uses_first_name", "ref": "lead", "weight": 10,
        "label": "Used their first name", "pass": "Using their name makes it personal.",
        "fail": "Use their first name in the confirmation." },
      { "id": "dash", "type": "no_em_dash", "ref": "lead", "weight": 5,
        "label": "No em dashes", "pass": "Reads like a person typed it.",
        "fail": "Leave out em dashes. They make texts read like a bot." },
      { "id": "read", "type": "conversation_read", "ref": "lead", "weight": 5,
        "label": "Opened the text", "pass": "You read their message.",
        "fail": "Open the conversation to read their message." }
    ]
  }$json$
),
(
  'crm_reschedule_tour', 'crm', 'Move a tour', 13,
  $json${
    "summary": "A lead booked for a tour today needs to move it to tomorrow morning.",
    "prompt": "{{lead.first_name}} has a Gym Tour today at 5:30 PM but just texted that they need to move it to tomorrow at 7 AM. Move the tour (don't book a second one) and text them back.",
    "hints": [
      "Find their tour in Calendars (Calendar View or Appointment List View) and open it.",
      "Change the date and time on the same appointment, then save.",
      "Reply in Conversations to confirm the new time."
    ],
    "seed": {
      "contacts": [{ "ref": "lead", "tags": ["web lead"] }],
      "appointments": [{ "ref": "lead", "calendar": "tour", "days": 0, "time": "17:30" }],
      "conversations": [{
        "ref": "lead", "unread": true,
        "messages": [{ "dir": "in", "body": "Hey, something came up tonight. Any chance I can do my tour tomorrow at 7am instead?", "minutes_ago": 6 }]
      }],
      "extra_contacts": 10, "auto_appointments": 8
    },
    "checks": [
      { "id": "moved", "type": "appointment_at", "ref": "lead", "calendar": "tour", "days": 1, "time": "07:00", "weight": 50,
        "label": "Moved to tomorrow at 7 AM", "pass": "The tour is now tomorrow at 7:00 AM.",
        "fail": "Their tour should be tomorrow at 7:00 AM." },
      { "id": "one", "type": "one_appointment", "ref": "lead", "calendar": "tour", "weight": 30,
        "label": "Moved, not double booked", "pass": "One tour on the calendar, at the new time.",
        "fail": "Move the existing tour instead of booking a new one. Two tours means a coach waits for someone who isn't coming." },
      { "id": "sent", "type": "reply_sent", "ref": "lead", "weight": 20,
        "label": "Texted to confirm", "pass": "You confirmed the new time.",
        "fail": "Text them back so they know the new time." }
    ]
  }$json$
),
(
  'crm_no_show', 'crm', 'Showed or no-show', 14,
  $json${
    "summary": "Two tours from yesterday evening still say Confirmed. One came in, one did not.",
    "prompt": "Yesterday at 5:30 PM {{came.name}} came in for their Gym Tour, but {{missed.name}} never showed. Both still say Confirmed. Mark each one correctly.",
    "hints": [
      "Open Calendars, then Appointment List View, and pick All.",
      "Use the status menu on each row: Showed for {{came.first_name}}, No Show for {{missed.first_name}}."
    ],
    "seed": {
      "contacts": [{ "ref": "came", "tags": ["web lead"] }, { "ref": "missed", "tags": ["web lead"] }],
      "appointments": [
        { "ref": "came", "calendar": "tour", "days": -1, "time": "17:30" },
        { "ref": "missed", "calendar": "tour", "days": -1, "time": "17:30" }
      ],
      "extra_contacts": 10, "auto_appointments": 8
    },
    "checks": [
      { "id": "noshow", "type": "appointment_status", "ref": "missed", "calendar": "tour", "status": "noshow", "weight": 60,
        "label": "Marked the no-show", "pass": "No Show marked, so the no-show follow-up can start.",
        "fail": "Mark the tour of the person who never came as No Show." },
      { "id": "showed", "type": "appointment_status", "ref": "came", "calendar": "tour", "status": "showed", "weight": 40,
        "label": "Marked the one who came", "pass": "Showed marked for the person who toured.",
        "fail": "Mark the tour of the person who came in as Showed." }
    ]
  }$json$
),
(
  'fd_past_due_payment', 'abc', 'Past due at check-in', 60,
  $json${
    "summary": "A member scans in and their account is past due. Check them in and take the payment on the card reader.",
    "prompt": "{{target.first_name}} scans their key tag ({{target.barcode}}) and the screen says PAYMENT OVERDUE. They owe {{target.past_due}} and want to pay it now with their card. Check them in and take the payment on the Lane/7000.",
    "hints": [
      "Scan the barcode in Club Check In. The red alert shows they are past due.",
      "Open their Member Detail and go to Invoices. Click Make Payment, choose Credit Card and let them tap on the Lane/7000.",
      "When it says APPROVED, click Finish. Then check them in if they aren't in yet."
    ],
    "seed": {
      "members": [{ "ref": "target", "status": "past_due", "past_due": 59.99, "next_due": 59.99, "days_overdue": 6 }],
      "feed": 6, "extra_members": 8
    },
    "checks": [
      { "id": "paid", "type": "payment_taken", "ref": "target", "tender": ["card"], "weight": 50,
        "label": "Collected the full past due by card", "pass": "Paid in full on the card reader.",
        "fail": "Take the whole past due amount by Credit Card on the Lane/7000." },
      { "id": "in", "type": "checked_in", "ref": "target", "weight": 30,
        "label": "Checked them in", "pass": "Checked in.",
        "fail": "They were never checked in. Scan their key tag in Club Check In." },
      { "id": "only", "type": "no_other_accounts", "ref": "target", "weight": 20,
        "label": "Didn't touch other accounts", "pass": "No other member's account changed.",
        "fail": "A payment, freeze or cancel landed on someone else's account." }
    ]
  }$json$
),
(
  'fd_freeze', 'abc', 'Freeze a membership', 70,
  $json${
    "summary": "A member is having surgery and wants to freeze for two months.",
    "prompt": "{{target.name}} is having knee surgery and wants to freeze their membership for 2 months starting today. Freezes can be up to 6 months. Set it up.",
    "hints": [
      "Find the member and open their Member Detail, then go to Invoices.",
      "Click Edit, then Freeze. Keep Duration on Fixed and set the End Date 2 months from today.",
      "Use Sign Document so they sign, then Save."
    ],
    "seed": { "members": [{ "ref": "target" }], "feed": 6, "extra_members": 8 },
    "checks": [
      { "id": "frozen", "type": "member_frozen", "ref": "target", "months": 2, "weight": 60,
        "label": "Froze for 2 months", "pass": "Frozen for exactly 2 months.",
        "fail": "Freeze the membership for 2 months, what they asked for." },
      { "id": "notcancel", "type": "member_not_cancelled", "ref": "target", "weight": 20,
        "label": "Didn't cancel", "pass": "The membership is paused, not cancelled.",
        "fail": "They wanted a freeze, not a cancellation." },
      { "id": "only", "type": "no_other_accounts", "ref": "target", "weight": 20,
        "label": "Right member only", "pass": "No other member's account changed.",
        "fail": "A payment, freeze or cancel landed on someone else's account." }
    ]
  }$json$
),
(
  'fd_cancel', 'abc', 'Cancel a membership', 80,
  $json${
    "summary": "A member is moving away and wants to cancel.",
    "prompt": "{{target.name}} is moving out of state and wants to cancel. Club policy: a $100.00 cancellation fee, and they pay their next month's dues ({{target.next_due}}). Cancel the membership.",
    "hints": [
      "Open their Member Detail, go to Invoices, then click Edit and Cancel Membership.",
      "Pick the reason. Under Payables, untick Do not bill any invoices and tick their next invoice. Enter a $100.00 Cancellation Fee Amount.",
      "Use Sign Document so they sign, then Save."
    ],
    "seed": { "members": [{ "ref": "target", "next_due": 60 }], "feed": 6, "extra_members": 8 },
    "checks": [
      { "id": "cancelled", "type": "member_cancelled", "ref": "target", "weight": 40,
        "label": "Cancelled the membership", "pass": "Membership cancelled.",
        "fail": "Use Cancel Membership on their account." },
      { "id": "fees", "type": "cancel_fees", "ref": "target", "fee": 100, "weight": 40,
        "label": "Charged the right amounts", "pass": "$100.00 fee plus next month's dues.",
        "fail": "Charge a $100.00 cancellation fee and bill their next invoice (one month of dues)." },
      { "id": "only", "type": "no_other_accounts", "ref": "target", "weight": 20,
        "label": "Right member only", "pass": "No other member's account changed.",
        "fail": "A payment, freeze or cancel landed on someone else's account." }
    ]
  }$json$
),
(
  'fd_new_agreement', 'abc', 'Sell a membership', 90,
  $json${
    "summary": "A walk-in wants to join on the 12 month plan and pay today by card.",
    "prompt": "{{walkin.name}} toured yesterday and wants to join on the Monthly 12 Month plan. Write up the New Agreement with their details, have them sign, then take today's payment by card on the Lane/7000.",
    "hints": [
      "Open New Agreement from the person icon in the top bar (or More).",
      "Work down the tabs on the left until each has a green check. Use their real name: {{walkin.first_name}} {{walkin.last_name}}.",
      "Sign Agreement, have them sign, then Save and Pay. In Point Of Sale pick yourself in the Sale Item box, click Check Out, open the list next to Cash, choose Credit Card and Continue."
    ],
    "seed": { "contacts": [{ "ref": "walkin" }], "feed": 6, "extra_members": 8 },
    "checks": [
      { "id": "saved", "type": "agreement_saved", "ref": "walkin", "plan": "monthly-12", "weight": 45,
        "label": "Wrote up the right plan", "pass": "Agreement saved on Monthly 12 Month for the right person.",
        "fail": "Save the agreement (Save and Pay, not Save & Hold) on Monthly 12 Month, with their name spelled right." },
      { "id": "paid", "type": "agreement_paid", "ref": "walkin", "plan": "monthly-12", "tender": ["card"], "weight": 55,
        "label": "Took today's payment by card", "pass": "Paid once by card in Point Of Sale on the new member.",
        "fail": "After Save and Pay, check out the agreement once in Point Of Sale by Credit Card." }
    ]
  }$json$
)
on conflict (key) do nothing;

notify pgrst, 'reload schema';

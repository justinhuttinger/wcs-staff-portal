# Training Simulator (Practice GHL + Practice ABC + AI sales calls) — Design

Date: 2026-12-10 · Status: draft for Justin's approval

## Intent / why

WCS wants one training environment for **new hires and current staff** to practice
the two systems they live in (GoHighLevel "Grow" and ABC Financial) and their sales
calls, with zero risk to real leads, members, or billing. ABC has no demo club, and
real GHL sub-accounts can text real people, so Justin chose to **build our own
copies** of the screens staff use, inside the Staff Portal, rather than sandbox the
real products. Owning the environment means scripted scenarios, automatic grading of
what people do, and one place to see everyone's progress.

## Goals

- Look-alike copies of the GHL and ABC screens for the task list below: same layout,
  nav, field names, button positions, so practice transfers to the real thing.
- Scenario-based practice ("missions"): a task prompt, a seeded fake world, a check
  of what the trainee did, a score + specific feedback.
- AI roleplay sales calls (existing WCS University grading) launched from inside the
  practice GHL, no phone needed.
- Works for new hires (a guided path) and current staff (repeatable drills).
- Manager view: progress per person for their club; corporate/admin all clubs.

## Non-goals

- Not a full clone of GHL or ABC. Only the screens the task list needs.
- No connection to real GHL, ABC, or member data. Ever. No outbound SMS/email.
- No vendor logos or product names (labelled "Practice CRM" / "Practice Front Desk").
- Not replacing the live University course in GHL in v1 (see Open questions).

## Anti-goals (a failure even if it "works")

- Real member/lead data appearing anywhere in it (repo is PUBLIC; all seed data invented).
- Screens that drift so far from the real ones that people learn the wrong clicks.
- A practice action that touches a real system.

## Scope: the tasks

**Practice GHL ("Grow")**
1. Conversations: read and reply to texts, log a call
2. Contact record: notes, tags, custom fields
3. Opportunities pipeline: move a lead between stages
4. Calendar: book, reschedule, no-show a tour / Day One
5. Smart lists: work a call list
6. AI sales calls dialed from a contact (Sarah / Marcus / Megan / Brandon / Tyler)

**Practice ABC**
1. Member lookup + check-in, incl. alerts (past due, frozen)
2. New membership sale
3. Day One / PT sale at the POS
4. **Drinks and snacks at the POS** (cash vs card)
5. Freeze and cancel (15-day rule, $100 fee + next month's dues; freeze up to 6 months)
6. Take a payment / update a card

## Approaches considered

- **A. Inside the Staff Portal as a Training tile (CHOSEN).** Existing login, roles,
  tile gating, Supabase, and University grading backend; manager view is cheap.
  Cost: grows an already large app; public repo means seed data must be invented.
- B. Separate app (Cloudflare Worker + D1, like WCS Games). Isolated and fast, but a
  second login/staff list and call grading would have to move or be bridged.
- C. Separate app with portal SSO + portal storage. B's isolation plus A's login, at
  the cost of two codebases to keep in sync. Little real gain over A.
- Also rejected earlier: a real GHL sub-account with fake data (risk of real sends via
  copied workflows; no ABC equivalent) — Justin preferred full ownership.

## Design

### Where it lives
- New portal tile **Training** (`key: 'training'`, group tools), visible to every
  role by default; add to `PORTAL_TILE_CATALOG` and the admin allow-list.
- Route `/training` → `TrainingApp` with three areas: **My Training** (path + drills +
  history), **Practice CRM**, **Practice Front Desk**. Managers also see **Team**.
- Practice screens open full-width inside the portal shell, with a slim mission bar
  on top (task prompt, timer, "Submit" / "Give up", hints).

### Simulated world (per attempt)
- Each mission attempt gets its own **sandbox state**: a JSON document of fake
  contacts, conversations, pipeline, calendar, members, agreements, products, till.
  Seeded from a mission's seed template + a generic fake-world generator.
- State lives client-side during the attempt (fast, no server chatter), every action
  is appended to an **action log**, and on Submit the final state + log are posted.
- Product list for the POS mirrors real WCS drink/snack names and prices (not member
  data; safe for the public repo), editable by admin.

### Missions and grading
- Mission = `{ key, system: crm|abc|call, title, prompt, seed, checks[], hints[], points }`.
- **Checks are deterministic rules** evaluated server-side against final state + log,
  e.g. "contact X has tag `tour-booked`", "appointment exists Tue 5pm for X",
  "cancel fee = $100 + next dues", "card tender, change not given". Each check has a
  pass message and a fail message ("You froze for 7 months; max is 6").
- Score = weighted checks, pass at 80 (matches University).
- **Call missions** reuse University: start a **Retell web call** in the browser
  (`/v2/create-web-call`, mic permission) with the persona's dynamic variables; the
  portal user's identity is attached at creation, so no "identify" workflow needed.
  Grading via existing `gradeTranscript`; results stored in the same tables.
- Free-text answers (e.g. the SMS reply a trainee writes) can optionally be graded by
  the LLM grader with a short rubric; everything else is rule-checked.

### New hires vs current staff
- **Path** (new hires): an ordered list of missions per role (front desk, sales,
  trainer), unlocking in order, ending in "graduated". Admin assigns a path at hire.
- **Drills** (everyone): any unlocked mission can be replayed any time; each replay
  re-randomizes names/times so it isn't memorized. Weekly "drill of the week" optional.
- Current staff can be marked as having the path pre-completed and use drills only.

### Manager view
- Team tab: people × missions grid (best score, attempts, last practiced), filter by
  club and path. Manager = own club, corporate/admin = all. Click a person → attempt
  history with feedback and call recordings.

### Data (new migration, applied at merge)
- `training_missions` (config jsonb, editable without redeploy, like `university_curriculum`)
- `training_paths` (role → ordered mission keys)
- `training_assignments` (user → path, pre-completed flag)
- `training_attempts` (user, mission, score, passed, checks jsonb, action_log jsonb,
  roleplay_session_id nullable, started/ended)
- Calls keep using `roleplay_sessions` / `roleplay_grades`, keyed by portal user id/email.

### Look-alike screens
- Built as React components from **screenshots Justin provides** of each real screen
  (one set per task). Shared shells: CRM left nav + top bar; ABC header + member
  panel + POS. Fidelity target: a staff member recognises every screen and the
  clicks land in the same places. No vendor logos/fonts/icons copied as assets.

### Build order (each a separate PR)
1. Foundation: tile, route, attempt/mission tables, mission runner + checks engine,
   one CRM mission (Conversations reply) end to end.
2. Practice CRM: contact, pipeline, calendar, smart lists missions.
3. Calls from the CRM via Retell web call.
4. Practice ABC: lookup/check-in, POS drinks/snacks, Day One/PT sale.
5. ABC: new membership sale, freeze/cancel, payments.
6. Paths + manager Team view.

## Constraints
- Public repo: invented names/phones only (555 numbers, example.com emails).
- Migrations applied at merge, one PR per concern, PRs opened not merged.
- Retell web calls need mic access on the device (desk PCs/iPads; verify headset).

## Left to the builder
- Component structure, state shape, check DSL details, generator details.
- Exact mission copy (draft from onboarding deck facts; Justin reviews).

## Calls I made (Justin to check)
- **Practice calls are separate from the live GHL University.** They are stored with
  `source='practice'` and a portal user id, skip `ghlWriteback` and University
  milestones entirely, and do not count toward University graduation. The live
  University course stays untouched in v1.
- **Path assignment:** an admin/manager picks the path when assigning; the default
  is suggested from the person's portal role. "Training graduated" shows as a column
  in the existing Training (New Hire) report rather than replacing it.
- **Manager** = the existing manager+ tier, scoped to their club; managers can assign
  paths and reset a person's attempts. Corporate/admin see all clubs.
- **POS drinks/snacks** catalog comes from the portal's Inventory products and prices.

## Defaults taken when Justin said "start building" (2026-12-10)
- **Scores are self-practice only in v1** (not onboarding sign-off), so client-held
  attempt state + server-side checks is acceptable. If scores later gate sign-off,
  the server replays the action log against the seed (log is already stored).
- **Screens are built approximate-first** from known GHL/ABC layouts, then restyled
  when Justin sends screenshots. Screen components keep styling isolated so restyle
  doesn't touch mission logic.
- **ABC sale rules** (plans, prices, fees, PT packages, tax, per-club or not) are
  asked for before PR 4; not needed for PRs 1-3.

## Change 2026-12-10 (Justin): environments first, missions embedded
- The Training tile opens on a choice: **GHL** or **ABC**. Each opens a free-play practice
  environment (a rich fake world, every built screen clickable) with a **Reset** button.
- Missions live inside each environment (a Missions button/drawer filtered to that system).
  Starting one swaps in the mission's own world + mission bar; after the result the trainee
  returns to free play. Free play is not graded or stored.
- The GHL/ABC words appear on the chooser only; the screens themselves stay unbranded.

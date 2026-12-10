# Training Simulator PR 1 (Foundation) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Training tile where a staff member opens the "Reply to a new web lead" mission in a look-alike CRM Conversations screen, replies, submits, and gets a rule-checked score with feedback.

**Architecture:** Missions live in `training_missions` (jsonb config, seeded by migration 284). The server builds a fresh fake world per attempt (`world.js`), stores it on a `training_attempts` row, and on submit grades the client's final state + action log with a pure checks engine (`checks.js`). The client runs the practice screen against a pure reducer (`sim/store.js`) that appends every action to a log.

**Tech Stack:** Express + Supabase (auth/), React + Vite (portal/), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-10-training-simulator-design.md`

## Global Constraints

- Public repo: invented data only. Phones `(503) 555-01xx`, emails `@example.com`.
- No call to GHL, ABC, Retell or any outbound send anywhere in this PR.
- No vendor logos or names; the CRM screen is labelled "Practice CRM".
- Pass mark **80**. Migration **284**, idempotent, applied at merge.
- Tile key `training`, seeded visible for team_member, lead, manager, director, corporate, admin.

## Review Focus

1. Submitting twice (double click) → second submit returns 409, attempt graded once. Test in Task 3.
2. Submitting another user's attempt id → 404. Test in Task 3.
3. Empty / whitespace-only reply → not counted as a sent message. Test in Task 4.
4. Unknown check type in a mission config → that check fails with a clear message, grading doesn't crash. Test in Task 1.
5. Client posts a forged state with extra contacts → checks read only contacts from the stored seed world. Test in Task 1.

---

### Task 1: Checks engine + world generator (pure)

**Files:**
- Create: `auth/src/services/training/checks.js`, `auth/src/services/training/world.js`
- Test: `auth/src/services/training/checks.test.js`, `auth/src/services/training/world.test.js`

**Interfaces:**
- Produces: `buildWorld(seedTemplate, rand = Math.random) -> World` where `World = { contacts: [{id, ref, first_name, last_name, phone, email, tags:[], notes:[]}], conversations: [{contact_id, unread:boolean, messages:[{dir:'in'|'out', body, at}]}], now }`. `seedTemplate.contacts[i].ref` (e.g. `"lead"`) is kept so checks address contacts by ref.
- Produces: `gradeAttempt(mission, seedWorld, finalState, actionLog) -> { score:0-100, passed:boolean, results:[{id, label, ok, message, weight}] }`.
- Check types (each `{id, type, ref, weight, label, pass, fail, ...}`): `reply_sent`, `reply_uses_first_name`, `reply_matches_any` (`words:[]`), `reply_ends_with_question`, `reply_max_length` (`max`), `conversation_read`, `tag_added` (`tag`), `no_em_dash`.
- "Reply" = the last `out` message to that contact present in finalState and absent from seedWorld, with non-whitespace body.

- [ ] Step 1: tests — `buildWorld` gives every contact a 555 phone + example.com email and keeps refs; two calls with different rand give different names. `gradeAttempt` on a perfect state scores 100/passed; on a state with no reply scores ≤ (100 - reply-dependent weights) and `reply_sent.ok === false` with the `fail` message; unknown type → `ok:false, message:'Unknown check type: x'`; a forged extra contact in finalState is ignored (contacts resolved by id from seedWorld); weights sum normalised to 100.
- [ ] Step 2: `cd auth && node --test src/services/training/` → FAIL.
- [ ] Step 3: implement. Name pools are local arrays of common first/last names.
- [ ] Step 4: run → PASS. Step 5: commit.

### Task 2: Migration 284

**Files:** Create `auth/migrations/284_training_simulator.sql`

Tables: `training_missions(key text pk, system text check in ('crm','abc','call'), title, config jsonb, sort int, is_active bool default true, updated_at)`, `training_paths(key pk, label, role_hint text, mission_keys text[])`, `training_assignments(staff_id uuid pk, path_key, precompleted bool default false, assigned_by uuid, assigned_at)`, `training_attempts(id uuid pk default gen_random_uuid(), staff_id uuid not null, mission_key, world jsonb not null, final_state jsonb, action_log jsonb, score int, passed bool, results jsonb, status text check in ('open','graded') default 'open', started_at default now(), submitted_at)`, index `(staff_id, mission_key)`. RLS enabled, no policies (service role only, matches other portal tables). `permission_catalog` row `('training','Training','Tools','team_member')` + `role_tool_visibility` for the six roles, `on conflict do nothing`. Seed mission `crm_reply_new_lead`:
- prompt: "A new web lead just texted the club. Reply the way you would on a real shift."
- seed: one contact ref `lead`, inbound message "Hi! How much is a membership at your gym?"
- checks: reply_sent (30), reply_uses_first_name (15), reply_matches_any words `["tour","come in","stop by","visit","day one","swing by"]` (20, fail: "Invite them in. Price is easier to sell in person."), reply_ends_with_question (15), reply_max_length 320 (10), no_em_dash (5), conversation_read (5).

- [ ] Step 1: write SQL. Step 2: parse-check with `node -e` reading the file (no DB). Step 3: commit. (Applied at merge, not now.)

### Task 3: API routes `/training`

**Files:** Create `auth/src/routes/training.js`, `auth/src/services/training/store.js` (Supabase reads/writes); Modify `auth/src/app.js` (mount), `auth/src/routes/admin.js` (`CUSTOM_TILE_KEYS` += `training`). Test: `auth/src/routes/training.test.js` with an injected fake store.

**Interfaces:** `createTrainingRouter({ store }) -> Router` (default export wires the real store). Routes, all `authenticate` + `requireTile('training')`:
- `GET /training/missions` → `{ missions:[{key,title,system,prompt,best_score,attempts,passed}] }`
- `POST /training/missions/:key/attempts` → `{ attempt:{id, mission:{key,title,prompt,hints}, world} }` (checks not sent to client)
- `POST /training/attempts/:id/submit` body `{final_state, action_log}` → `{ score, passed, results }`; 404 if not caller's; 409 if already graded (status flip is conditional: `update ... where status='open'`).
- `GET /training/attempts?mission=` → caller's history, newest first, limit 50.
Store methods: `listMissions()`, `getMission(key)`, `createAttempt(row)`, `getAttempt(id)`, `gradeAttemptIfOpen(id, staffId, patch) -> row|null`, `listAttempts(staffId, missionKey)`, `bestByMission(staffId)`.

- [ ] Step 1: tests for the four routes incl. Review Focus 1 and 2 (supertest-free: call handlers via the app with `node:http` like other route tests — copy the pattern in `auth/src/routes/adsTokens.test.js`).
- [ ] Steps 2-5: fail → implement → pass → commit.

### Task 4: Client sim store + Practice CRM Conversations screen

**Files:** Create `portal/src/components/training/sim/store.js` (+ `store.test.mjs`), `portal/src/components/training/crm/CrmShell.jsx`, `crm/Conversations.jsx`, `crm/crm.css`.

**Interfaces:** `simReducer(state, action) -> state`; `initSim(world) -> {state:world, log:[]}`; `dispatchSim(sim, action) -> {state, log}` appends `{...action, at: ISO}`. Actions: `open_conversation {contact_id}` (sets unread false), `send_message {contact_id, body}` (ignored when body trims to empty — Review Focus 3), `add_tag {contact_id, tag}`, `remove_tag`.
CrmShell: dark left icon rail (Dashboard, Conversations, Calendars, Contacts, Opportunities, Settings — only Conversations active, others show "Coming in a later lesson"), top bar with "Practice CRM" + location name "Practice Club". Conversations: three columns (list with unread dot + preview / thread with composer "Type a message", SMS tab, Send / contact details panel with name, phone, email, tags + add tag).

- [ ] Step 1: reducer tests (empty message ignored, open marks read, log grows per action). Steps 2-5.

### Task 5: Training app + tile wiring

**Files:** Create `portal/src/components/training/TrainingApp.jsx`, `trainingApi.js`, `MissionBar.jsx`, `ResultPanel.jsx`. Modify `portal/src/App.jsx` (state `showTraining`, tools list entry, render), `portal/src/components/ToolGrid.jsx` (`onTraining` prop, `TILE_ICONS.training`, both layouts), `portal/src/config/portalTiles.js` (catalog entry).

TrainingApp: home = mission cards (title, system badge, best score, Start/Practice again) + back; runner = MissionBar (prompt, elapsed timer, Hints toggle, Submit, Quit) over CrmShell; submit → ResultPanel (score ring, pass/fail, each check with ✓/✗ + message, "Try again" / "Back to missions").

- [ ] Step 1: `cd portal && npx vite build` passes. Step 2: `node --test` on portalTiles test still passes. Step 3: commit.

### Task 6: Verify + PR

- [ ] `cd auth && node --test src/` all pass; `cd portal && npx vite build` ok.
- [ ] Push branch, open PR (not merge) noting migration 284 to apply at merge.

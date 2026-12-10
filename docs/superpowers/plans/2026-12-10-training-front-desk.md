# Training Simulator PR 2 (Practice Front Desk: check-in + POS) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use `- [ ]`.

**Goal:** Practice Front Desk (ABC Ignite look-alike) with check-in and point-of-sale missions, graded like the CRM mission.

**Architecture:** Extends PR 1. `world.js` learns members, products (drawn from a catalog the server reads from `inventory_items`), a recent check-in feed, and prompt variables. `checks.js` resolves refs across contacts/members/products and adds check-in and sale checks. The browser sim gains `check_in` and `complete_sale`. A new `abc/` screen set renders by `mission.system === 'abc'`. Migration 285 seeds four missions; no schema change.

**Spec:** `docs/superpowers/specs/2026-12-10-training-simulator-design.md`

## Global Constraints
- Public repo: invented people only. Product names/prices are read from the DB at attempt time, never committed.
- Look-alike of ABC Ignite from Justin's screenshots (black header `#1b1b1b` with "<club#><Club>", tab bar, right "Club Check In" panel, grey `#ebebeb` body with white cards). No ABC logo/name: header reads "Practice Club".
- Oregon: no sales tax (tax $0.00, matches every recorded sale).
- Pass 80. Migration 285, idempotent, applied at merge.

## Review Focus
1. Two members share a last name: checking in the wrong one fails `checked_in` and `no_wrong_checkins`. Test in Task 2.
2. Duplicate sale (trainee clicks Pay twice) → `one_sale` fails. Test in Task 2.
3. Catalog empty or DB down → world falls back to a built-in generic catalog, mission still starts. Test in Task 1/3.
4. Prices from posted state are ignored; totals are computed from the seed world's product prices. Test in Task 2.
5. Unrendered `{{var}}` in a prompt (bad ref) → left visible rather than crashing. Test in Task 1.

### Task 1: world.js members/products/feed/vars + renderText
- `buildWorld(seed, rand, now, { catalog })`; seed adds `members[{ref, membership_type, status, share_last_name_with, alerts, past_due}]`, `products[{ref, category}]`, `shelf: n` (extra products for the POS grid), `feed: n` (background members with recent check-ins).
- World adds `members[{id, ref, first_name, last_name, barcode(6 digits, unique), membership_type, status, birth_year, past_due, next_due, alerts[]}]`, `products[{id, ref, name, category, price:number}]`, `checkins[{member_id, at, via}]`, `sales[]`, `club:{number:'00000', name:'Practice Club'}`, `vars{}`.
- `renderText(str, world)` replaces `{{ref.field}}` from `world.vars`; unknown stays as-is.
- `FALLBACK_CATALOG` (generic names) when catalog has no item for a category.

### Task 2: checks.js new types
`checked_in{ref}`, `no_wrong_checkins{ref}`, `sale_items{items:[{ref,qty}]}`, `sale_member{ref|null}`, `sale_tender{tender:[...]}`, `cash_tendered{amount}`, `one_sale`. "New" = beyond what the seed world held. Totals from seed product prices.

### Task 3: route + store
`store.productCatalog()` → `[{name, category, price}]` from `inventory_items` (Drinks, Snacks, PROTEIN BARS; not archived; price>0; name on ≥2 clubs; modal price), cached 10 min; errors → `[]`. Start attempt passes it to `buildWorld`; `publicMission` renders prompt + hints with the world.

### Task 4: sim store actions
`check_in{member_id, via}` appends to `checkins`; `complete_sale{member_id|null, lines:[{product_id, qty}], tender, cash_tendered}` appends to `sales` (ignored when lines empty).

### Task 5: Front desk screens + wiring
`abc/AbcShell.jsx` (header, tabs Club Home / Check In / Members / Calendar / Point Of Sale / Reporting / More, right Club Check In panel with search + feed + alert pills), `abc/AttendedCheckIn.jsx` (photo placeholder, Member card + Alerts, Member Details), `abc/FindMember.jsx` (modal grid), `abc/PointOfSale.jsx` (member search, category select, item tiles, cart table, footer totals, Quick Cash / Card on File / Pay with tender dialog). TrainingApp picks shell by `mission.system`. Throwaway preview + screenshots in Chrome.

### Task 5b: Environments + embedded missions
- `GET /training/sandbox/:system` (crm|abc) → `{ world }` built from `services/training/sandbox.js` seeds (CRM: 8 contacts, 5 conversations, 2 unread; ABC: 24 members incl. shared last names, past due and frozen alerts, feed 8, shelf 24). Not stored.
- TrainingApp: chooser (GHL / ABC cards) → environment (shell + screens on the sandbox world, Reset, Missions drawer listing that system's missions with best score) → mission (attempt world + MissionBar) → result → back to environment.

### Task 6: Migration 285 (4 missions), full suite, build, PR.

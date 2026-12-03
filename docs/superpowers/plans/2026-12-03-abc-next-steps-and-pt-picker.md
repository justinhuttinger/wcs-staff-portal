# WCS ABC Next Steps timing + Sell PT picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Open the Next Steps popup once per sale after the POS payment (with Skip and the join-tool look), and add a Sell PT button + stepped PT plan / trainer / commission picker on ABC's recurring service wizard.

**Architecture:** Detection stays in the ABC preload (`launcher/src/abc-scraper.js`), which reports sign-up / POS events over IPC; a new main-process module `launcher/src/signup-trigger.js` owns arm / fire / once-per-sale state. The popup page is `portal/public/welcome.html`. The PT picker is a shadow-root overlay in the preload, like the membership plan picker.

**Tech Stack:** Electron preload (contextIsolation off for ABC tabs), plain DOM, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-03-abc-next-steps-and-pt-picker-design.md`

## Global Constraints

- Two PRs: **PR 1** branch `feat/abc-next-steps-after-pos` (Tasks 1-4), **PR 2** branch `feat/abc-sell-pt` (Tasks 5-8), both off `origin/master`.
- New sign-up trigger and everything PT: WCS ABC only (`IS_ABC_APP`). Portal app keeps the PDF trigger, plus once-per-sale dedupe.
- Repo is PUBLIC: no real member/staff names in code, tests, commits or PRs.
- Preload is sandboxed: tests extract pure helpers from `abc-scraper.js` source by regex (pattern in `launcher/src/plan-picker.test.js`). Main-process modules are `require`d normally.
- Tests: `node --test launcher/src/` from repo root.
- Never overwrite an existing service's trainer/commission unless staff click Change.
- Local test build version must sort below the next release (e.g. `0.0.26-test.1`), never `0.0.27`.

## Review Focus

- A reprint / back-navigation to the signed PDF after the popup already fired -> no second popup (Task 1 test `fires once per key`).
- Payment voided or returned on POS -> no popup (Task 2 test `void does not count as paid`).
- Sale with money due that staff abandon (leave POS unpaid) -> no popup (Task 1 test `non-zero due never uses fallback`).
- Wizard opened for an existing service with a plan set -> compact bar only, nothing changed (Task 7 test via `ptPickerShouldOpen`).
- Employee search with no match / ABC RPC error -> message in picker, ABC's own fields left usable (Task 8).

---

## PR 1: Next Steps popup

### Task 1: signup-trigger state module

**Files:**
- Create: `launcher/src/signup-trigger.js`
- Test: `launcher/src/signup-trigger.test.js`

**Interfaces:**
- Produces: `createSignupTrigger({ load: () => object, save: (state) => void, now: () => number })` returning:
  - `arm(member)` – member = `{ firstName, lastName, email, phone, salesperson, staffName, dueToday: number|null }`. Keeps one armed sign-up; ignored while a pending sale for the current arm is known (primary member stays).
  - `posPending(saleId)` – binds the armed sign-up to a POS pending sale id.
  - `paid(saleId)` -> member | null – returns the armed member once if `saleId` matches and its key was not fired; records the key.
  - `nextPage({ isPendingPos })` -> member | null – $0 fallback: only when armed, not bound to a sale, `dueToday === 0` and `!isPendingPos`; key = `lower(first|last|email)|YYYY-MM-DD`.
  - `firedRecently(key)` -> boolean; `keyFor(member)` -> string.
  - Fired keys kept 24h (`FIRE_TTL_MS = 24*3600e3`), armed data dropped after 2h (`ARM_TTL_MS = 2*3600e3`).

- [ ] **Step 1: Write failing tests** in `signup-trigger.test.js` with a fake clock and in-memory store:
  - `fires on paid for the bound sale`: arm(m); posPending('S1'); paid('S1') deepEquals m.
  - `fires once per key`: second paid('S1') -> null; arm(m) again + posPending('S1') + paid('S1') -> null.
  - `wrong sale id does not fire`: posPending('S1'); paid('S2') -> null.
  - `zero due fires on next non-POS page`: arm({...m, dueToday: 0}); nextPage({isPendingPos:false}) deepEquals; again -> null.
  - `non-zero due never uses fallback`: arm({...m, dueToday: 35}); nextPage({isPendingPos:false}) -> null; dueToday null -> null too.
  - `armed data expires after 2h`: arm; advance 2h+1; posPending('S1'); paid('S1') -> null.
  - `fired keys survive reload`: new trigger from same store still refuses 'S1' within 24h, accepts after 24h.
  - `later PDF for same sale keeps primary`: arm(a); posPending('S1'); arm(b); paid('S1') deepEquals a.
- [ ] **Step 2:** `node --test launcher/src/signup-trigger.test.js` -> FAIL (module missing).
- [ ] **Step 3:** Implement. Pure module, no Electron imports; `setup({ app })` helper exported separately returns a trigger backed by `userData/signup-trigger.json`.
- [ ] **Step 4:** tests PASS.
- [ ] **Step 5:** Commit `feat(abc): once-per-sale sign-up trigger state`.

### Task 2: Preload detection (PDF arm, POS pending/paid, due today)

**Files:**
- Modify: `launcher/src/abc-scraper.js` (`watchMainFrame`, new helpers near it, DOMContentLoaded loop)
- Test: `launcher/src/signup-detect.test.js`

**Interfaces:**
- Produces (pure, regex-extractable): `readDueToday(doc) -> number|null` (sum of `input[id^="pay"][id$="FIRST_MONTH_CODE"]` values in `#agreementForm`; null if none found or any non-numeric), `posSaleState(page, receiptText) -> { pendingId, active, paid }` where `paid = !active && /^\d+-\d+-\d+$/.test(receiptText.trim())`.
- IPC sent (WCS ABC): `abc-signup-armed` (member + staffName + dueToday), `abc-pos-pending` `{ saleId }`, `abc-pos-paid` `{ saleId, receipt }`, `abc-main-page` `{ isPendingPos }` on every `#main` load after the PDF. Portal app: keeps sending `abc-signup-detected` on the PDF load.

- [ ] **Step 1: Write failing tests** (extract `posSaleState`, `readDueToday` from source; fake doc with `querySelectorAll`):
  - `pending sale before payment`: page `{pendingTransactionId:'T', pendingPosTransactionActive:true}`, receipt 'Last sale receipt number' -> `{pendingId:'T', active:true, paid:false}`.
  - `paid after checkout`: active false, receipt '30935-34-198' -> paid true.
  - `void does not count as paid`: active true, receipt '30935-34-198' -> paid false.
  - `due today sums first-month inputs`: values '35.00','0' -> 35; none -> null; 'abc' -> null; '0.00' -> 0.
- [ ] **Step 2:** run -> FAIL.
- [ ] **Step 3:** Implement helpers; while `/eae/create.spr` form is open keep `lastDueToday = readDueToday(doc)`; on PDF load (WCS ABC) send `abc-signup-armed` with `dueToday: lastDueToday`, reset it. In the 1s loop (WCS ABC, top window), when `#main` path is `/PointOfSaleCommand3.pml` and `doc.referrer` contains `StandAloneAgreementPdfCommand`, read `frame.page` + `#lastSaleReceiptNumber` text; send `abc-pos-pending` once per pendingId, then `abc-pos-paid` once when `paid` flips true for that id. On each `#main` load send `abc-main-page`.
- [ ] **Step 4:** tests PASS; `node --test launcher/src/` all PASS.
- [ ] **Step 5:** Commit `feat(abc): detect POS payment after a signed agreement`.

### Task 3: main.js + overlay wiring

**Files:**
- Modify: `launcher/src/main.js` (around `ipcMain.on('abc-signup-detected'`), `launcher/src/overlay.js`

**Interfaces:**
- Consumes: Task 1 `setup`, Task 2 IPC names.
- Produces: `showOverlay(member, mainWindow, tabManager, { mode })` unchanged signature; post-signup window becomes `FREE_WINDOW` (title 'WCS — Next Steps', 1100x750, centered), `addWindowKeys`.

- [ ] **Step 1:** WCS ABC: `abc-signup-armed` -> `trigger.arm(withSalesperson(data))`; `abc-pos-pending` -> `posPending`; `abc-pos-paid` -> `paid` -> `showOverlay`; `abc-main-page` -> `nextPage` -> `showOverlay`. Portal: `abc-signup-detected` -> skip if `trigger.firedRecently(keyFor(member))`, else record + show. Log each decision with `log('[signup] ...')` (no member names in logs beyond what exists today).
- [ ] **Step 2:** overlay.js: both branches use `FREE_WINDOW`; drop `parent/modal/frame:false` for the auto popup.
- [ ] **Step 3:** `node --test launcher/src/` PASS; `node -e "require('./launcher/src/signup-trigger')"` OK.
- [ ] **Step 4:** Commit `feat(abc): open Next Steps after the POS payment, once per sale`.

### Task 4: welcome.html restyle + Skip

**Files:**
- Modify: `portal/public/welcome.html`

- [ ] **Step 1:** Post-signup flow (no `mode`): skip intro; open Day One as "Step 1 of 2", then VIPs "Step 2 of 2". Footer buttons: `Skip` (dark secondary) = next step / close on last; primary red `Next: VIPs →` then `Done`. Keep `mode=dayone` / `mode=tour` behaviour (single screen, Done).
- [ ] **Step 2:** Join-tool look: 6px red top bar, eyebrow "NEW MEMBER", step tag pill, two step pills (Day One / VIPs, current red, done check), WCSDisplay font (`@font-face` from `https://westcoaststrength.com` as portal uses, Bebas Neue fallback), Inter/Roboto body, grey chips for email/phone/salesperson, red CTA `#ff0000`-family as portal, dark `#231f20` secondary.
- [ ] **Step 3:** Open the file in a browser with `?firstName=Test&lastName=Member&email=t@example.com&location=Salem`: steps, Skip and Done work; `?mode=dayone` still single-screen.
- [ ] **Step 4:** Commit `feat(welcome): Next Steps restyle, straight to Day One, Skip`.

---

## PR 2: Sell PT

### Task 5: PT plan parser + step walk

**Files:**
- Modify: `launcher/src/abc-scraper.js` (new section after the membership picker)
- Test: `launcher/src/pt-picker.test.js`

**Interfaces:**
- Produces: `parsePtPlan(name) -> { name, kind: 'PIF'|'Recurring', type, freq, term, termMonths }`; `ptChoices(plans, key) -> string[]` for keys `kind`,`type`,`freq`,`term`,`id`; `PT_STEPS = [['kind','Type','PIF or recurring?'],['type','Who','Who is training?'],['freq','How often','How many times a week?'],['term','Term','How long?']]`.
  - `PAID IN FULL 60` -> kind PIF, type 'PIF', freq '', term ''.
  - `SINGLE 2XWEEK M2M` -> Recurring, type 'Single', freq '2x a week', term 'Month to Month', termMonths 0.
  - `PARTNER 1XWEEK 3MONTH` -> Partner, '1x a week', '3 months', 3. `SINGLE 3XWEEK 12MONTH` -> '12 months', 12.
  - `GROUP TRAINING 3XWEEK` -> type 'Group Training', term ''. `STUDIO X 1XWEEK` -> 'Studio X'. `ONLINE TRAINING` -> Recurring, type 'Online Training', freq '', term ''.
  - `ptChoices(...,'kind')` order PIF first if present else Recurring; `type` keeps ABC order with Single first; `freq` 1x<2x<3x; `term` Month to Month first then by months.

- [ ] **Step 1:** Failing tests with the 23 Salem names from the spec, asserting the parses above and: `ptChoices(recurring,'type')` = `['Single','Partner','Group Training','Studio X','Online Training']`; Single terms = `['Month to Month','6 months','12 months']`; Partner terms = `['Month to Month','3 months']`; PIF pool has one `id` (step skipped).
- [ ] **Step 2:** run -> FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(abc): parse PT recurring service plans`.

### Task 6: Sell PT button

**Files:** Modify `launcher/src/abc-scraper.js`

**Interfaces:** `updateSellPtButton()` called from the 500ms WCS ABC loop.

- [ ] **Step 1:** When `#main` doc has `.agreement-service-page` and `#printSummaryButton` and no `[data-wcs-sell-pt]`: insert `<button type=button data-wcs-sell-pt class="button-theme-bootstrap button-secondary button-medium margin-left-8px">Sell PT</button>` before `#printSummaryButton`. Click: member id = `formWizard.selectedMemberId.value`; set `#changePageUrl` = `/RecurringServiceCommand.pml?wizardFirstLoad=1&command=AgreementCommand&startingMemberId=` + id, `#userAction` = `refresh`, `formWizard.submit()`.
- [ ] **Step 2:** Commit `feat(abc): Sell PT button on the member Services tab`.

### Task 7: PT plan picker on the wizard

**Files:** Modify `launcher/src/abc-scraper.js`; Test: extend `launcher/src/pt-picker.test.js`

**Interfaces:**
- Produces: `ptPickerShouldOpen(planValue, justPicked) -> boolean` (true when plan is '' or 'None' or `justPicked`); `updatePtPicker()` in the 500ms loop.
- Consumes: Task 5 helpers; `PLAN_PICKER_CSS`, `ensureDisplayFont`.

- [ ] **Step 1:** Failing test: `ptPickerShouldOpen('None', false)` true; `('abc123', false)` false; `('abc123', true)` true.
- [ ] **Step 2:** Implement on `/RecurringServiceCommand-RecurringServiceTag/RecurringServiceCommand.pml` or `/RecurringServiceCommand.pml` with `#planId`: hide the Plan `<tr>`, insert a shadow host at the top of the Setup section, render stepper/tiles (same markup classes as the membership picker) walking `PT_STEPS` then `id`. Choose: `#planId.value = id`, `#changedPlan.value = '1'`, `sessionStorage['wcsPtJustPicked'] = id`, call frame `wizardRefreshForm()`. Compact bar "PLAN / name" + Change plan; link "Use ABC plan list" shows ABC's row.
- [ ] **Step 3:** tests PASS. **Step 4:** Commit `feat(abc): stepped PT plan picker on the recurring service wizard`.

### Task 8: Trainer + Commission search steps

**Files:** Modify `launcher/src/abc-scraper.js`; Test: extend `pt-picker.test.js`

**Interfaces:**
- Produces: `filterEmployees(list, query) -> list` (drops `id === 'Select One'` and `selectable === false`; case-insensitive match on every word of query in name; max 50), `rpc(frame, name, ...args) -> Promise` (wraps DWR `{callback, errorHandler, timeout: 15000}`).
- Consumes: `RecurringServiceRpc.getCommissionEmployees('All','')`, `.startSetCommissions()`, `.putCommissionEmployees(ids, '100', names)` -> `[message, label]`; frame `setServiceEmployeeCallback([id],[name])`; `#commission`.

- [ ] **Step 1:** Failing tests for `filterEmployees`: drops Select One/unselectable; 'jo sm' matches 'John Smith' not 'Jo Brown'; empty query returns first 50.
- [ ] **Step 2:** Implement: when `sessionStorage['wcsPtJustPicked'] === #planId.value` (or `#serviceEmployeeId` empty/'None' after a fresh pick) show step "Trainer" (search input + results list, arrow keys + Enter), then "Commission" (tile "Same as trainer" + search). On commission pick: `setServiceEmployeeCallback`, then `startSetCommissions` then `putCommissionEmployees`; message -> show error, keep ABC's Commissions link usable; label -> `#commission` html. Clear the sessionStorage flag. Compact bar shows Plan · Trainer · Commission, Change re-opens the relevant step.
- [ ] **Step 3:** tests PASS; full `node --test launcher/src/` PASS.
- [ ] **Step 4:** Commit `feat(abc): searchable trainer and commission on PT sales`.

### Task 9: Local test on Justin's machine

- [ ] Merge both branches into a throwaway `test/abc-next-steps-pt` branch locally (not pushed).
- [ ] Serve `portal/public` locally (`npx http-server portal/public -p 5199`), run WCS ABC in dev: `WCS_APP_MODE=abc WCS_PORTAL_URL=http://localhost:5199 npx electron@42.11.10 .` from `launcher/` (after `npm ci`). If dev mode can't run beside the installed app, build `npm run dist:abc` with `-c.extraMetadata.version=0.0.26-test.1` and install with `/S`, then reinstall released 0.0.26 after testing.
- [ ] Justin runs: a sale with $ due -> popup after payment only, once; reprint PDF -> no popup; Skip/Done; Sell PT -> picker -> trainer/commission filled.

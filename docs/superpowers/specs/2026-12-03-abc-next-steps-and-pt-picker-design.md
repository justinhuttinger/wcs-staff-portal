# WCS ABC: Next Steps popup timing + Sell PT picker

Date: 2026-12-03. Two pieces of work, each its own PR (popup first).
Both live in the WCS ABC app (`launcher/src/abc-scraper.js` preload, `launcher/src/main.js`,
`launcher/src/overlay.js`) plus the portal page `portal/public/welcome.html`.

## Why

1. **Next Steps popup** (Book Day One + Submit VIPs after a sign-up) opens at the wrong time
   and sometimes more than once for the same member. Today it opens every time the `#main`
   frame loads `StandAloneAgreementPdfCommand.pml` (the signed agreement PDF), which happens
   again on a reprint, a re-view or navigating back. Nothing remembers that a member already
   got it. It also opens before the member has paid, while staff are still mid-sale.
2. **Selling PT recurring services** in ABC means picking from one long Plan dropdown
   (23 plans at Salem). Justin wants the same stepped picker the membership plan screen got
   (#1228/#1231), tuned to how trainers sell PT.

## Goals

- Popup opens once per sale, after the first-month payment goes through in POS.
- Popup has a Skip, and looks like our other tools (Online Join / Cancel Tool look).
- A **Sell PT** button on the member's Services tab opens ABC's recurring service wizard.
- On that wizard, a stepped picker replaces the Plan dropdown.

## Non-goals

- ABC still does the sale, signing, pricing, payment and commissions. We only pick the plan
  (PT) and decide when to open the popup.
- No change to the Day One booking page or VIP site themselves (they load in the popup as now).
- No change to the Book Day One / VIPs toolbar buttons or the call banner (mode=dayone/tour).
- No Club Account forcing (see the 11-23 regression, #1239).

## Anti-goals

- The popup opening twice for one sale, or opening for a sale that was never paid.
- A popup that blocks ABC with no way out.
- Breaking a PT sale because we set a field ABC then rejects.

## Constraints / facts (captured live 2026-12-03, Salem)

**Sign-up -> POS flow**
- After Sign Agreement, `#main` loads `StandAloneAgreementPdfCommand.pml?command=/eae/create.spr...`,
  then ABC opens POS: `PointOfSaleCommand3.pml` with `document.referrer` = that PDF URL.
- POS frame exposes `window.page` with `memberId`, `pendingTransactionId` (one id per
  pending EAE sale), `pendingPosTransactionActive: true`, `clubNumber`. Cart shows
  `TEMPORARY DUES PAYMENT` (the due-today amount) plus any add-ons.
- On a completed payment (tested: Quick Cash $1.00) the page does NOT reload.
  `page.pendingPosTransactionActive` flips to `false`, `#lastSaleReceiptNumber` changes from
  the placeholder "Last sale receipt number" to a receipt number (`<club>-<n>-<n>`), the
  member clears from the cart, and a "Last Sale" panel shows member + receipt + amount.
  `#receiptDialog` is not shown automatically.

**Recurring service wizard**
- Services tab (`AgreementCommand.pml`, `.agreement-service-page`) has
  `#printSummaryButton` inside `div.col.d-flex.justify-content-end.form-group` (with
  `#printDetailsButton`). ABC buttons use class `button-theme-bootstrap button-secondary button-medium`.
- ABC's "+" on the Recurring view opens the wizard by submitting `formWizard` with
  `changePageUrl=/RecurringServiceCommand.pml?wizardFirstLoad=1&command=AgreementCommand&startingMemberId=<memberId>`
  and `userAction=refresh` (the member id is the form's `selectedMemberId`).
- Wizard: `RecurringServiceCommand-RecurringServiceTag/RecurringServiceCommand.pml`,
  title "Edit Recurring Service", `page.beanName = ...RecurringServiceBean`.
  Plan = `select#planId`, inline `onchange="$('#changedPlan').val('1'); wizardRefreshForm()"`
  (full page reload). After a plan is picked ABC fills and disables Recurring Type, PDF,
  Event Type, Event Level, Service, Cross Club, Expiration. Staff still set Campaign,
  Commissions and the later wizard steps. Step count grows (1 of 2 -> 1 of 3).
- Salem plan names (option text):
  `PAID IN FULL 60`; `SINGLE {1,2,3}XWEEK {M2M,6MONTH,12MONTH}`;
  `PARTNER {1,2,3}XWEEK {M2M,3MONTH}`; `GROUP TRAINING {1,2,3}XWEEK`;
  `STUDIO X {1,2,3}XWEEK`; `ONLINE TRAINING`. Other clubs may differ (parse, don't hardcode).

## Approaches considered

**Popup timing**
1. **Arm on signed PDF, fire on POS payment complete (chosen by Justin).** Once per pending
   sale id. Needs DOM detection on POS, which we now have.
2. Keep the PDF trigger, dedupe per member. Fixes duplicates, keeps the wrong moment.
3. Button only, no auto popup. Never wrong, but staff forget.

**PT picker**
- **Overlay on ABC's own wizard (chosen):** same technique as the membership picker; ABC
  still validates and sells. Alternative was selling via the ABC API
  (`POST /members/{id}/recurringservices`), rejected: needs Club Charge Privilege per member,
  only `PAID IN FULL 60` is web-enabled, and it bypasses ABC's wizard (PDF/signing/commissions).

## Design: PR 1, Next Steps popup

**Trigger (abc-scraper.js + main.js)**
- On the signed PDF load (existing `watchMainFrame` hook): do the final scrape and send
  `abc-signup-armed` with member data + staff name instead of opening the popup.
  main keeps it as `armedSignup` (with a timestamp).
- Poll (existing 500ms loop, WCS ABC only) for the POS frame. When `#main` is
  `PointOfSaleCommand3.pml` and `document.referrer` contains `StandAloneAgreementPdfCommand`
  and `page.pendingPosTransactionActive === true`, remember `{ pendingTransactionId, memberId }`
  for that frame load.
- Fire when, for that remembered sale, `page.pendingPosTransactionActive` becomes `false`
  AND `#lastSaleReceiptNumber` text matches `/^\d+-\d+-\d+$/`. Send
  `abc-signup-paid { pendingTransactionId, receipt }`; main opens the popup with the armed data.
- **$0 due today:** while the agreement form (`/eae/create.spr`) is open, read the due-today
  total from Payment Amounts and send it with the armed data. Only when that total was $0
  AND the next `#main` load after the PDF is not POS with an active pending sale, fire on that
  load (key = member name+email+date). A non-$0 sale never uses this path, so a late POS, a
  reprint or walking away unpaid can't open it. Unverified live: check on the first $0 sale.
- **Once:** main keeps a small persisted set (userData JSON) of fired keys
  (`pendingTransactionId`, or the $0 fallback key) for 24h; a key already there never opens
  the popup again. Armed data older than 2h is dropped.
- Voiding / returning a sale never fires (only the pending -> done transition does).

- **Which app:** the new arm-then-pay trigger runs in WCS ABC only (`IS_ABC_APP`). The Portal
  app's ABC tab keeps today's PDF trigger, plus the once-per-sale dedupe (keyed member
  name+email+date), so no Portal release is required for PR 1 to be correct.
- **Several members on one sale:** the popup is for the primary member only (the one scraped
  from the agreement's Personal section); armed data is not replaced by a later PDF load for
  the same pending sale.
- Poll on the existing 1s `watchMainFrame` interval (or the 500ms scrape loop); either is fine.

**Popup (welcome.html + overlay.js)**
- Goes straight to Day One (step 1 of 2), then VIPs (step 2 of 2); the pick-which-first
  intro screen is removed for the post-signup flow. `mode=dayone` / `mode=tour` unchanged.
- Footer: **Skip** (dark/secondary) moves to the next step; on the last step it closes.
  Primary red button: "Next: VIPs" then "Done".
- Restyle to the join-tool look used by Online Join and the Cancel Tool: red top bar,
  eyebrow + step tag + step pills, WCSDisplay font for headings, red primary CTA, dark
  secondary button. Header shows member name, email, phone, salesperson chips.
- Window: a normal movable window (`FREE_WINDOW`, like the button-opened popup) instead of
  the frameless modal, since Skip/X are now the way out. Escape still closes.
- welcome.html deploys with the portal; trigger needs a WCS ABC release (bump
  `extraMetadata.version` in electron-builder.abc.yml, tag `abc-v0.0.27`).

## Design: PR 2, Sell PT picker

**Sell PT button**
- On the Services tab (any view), insert a button "Sell PT" immediately left of
  `#printSummaryButton`, same ABC classes. Click: set `#changePageUrl` to the wizard URL with
  the page's `selectedMemberId`, `#userAction=refresh`, submit `formWizard` (as ABC's "+").
- WCS ABC only, idempotent (marker attribute), all roles.

**Picker on the wizard**
- On `RecurringServiceCommand.pml` with `#planId` present: hide ABC's Plan row and show the
  stepped picker (shadow root, reuse `PLAN_PICKER_CSS` look: stepper, tiles, compact
  "Plan: X / Change plan" bar, "Use ABC plan list" escape link).
- Parse `PT` plan names: `PAID IN FULL <n>` -> kind PIF, package = name;
  `<TYPE> <n>XWEEK [<TERM>]` -> kind Recurring, type (SINGLE/PARTNER/GROUP TRAINING/STUDIO X),
  freq (1x/2x/3x a week), term (M2M -> Month to Month, `<n>MONTH` -> n months);
  anything else (e.g. ONLINE TRAINING) -> Recurring, type = its own name.
- Steps: **Kind** (PIF / Recurring) -> PIF: **Package** -> pick. Recurring: **Type**
  (Single / Partner / Group Training / Studio X / Online...) -> **How often** (1x/2x/3x week)
  -> **Term** (Month to Month, 3, 6, 12 months; sorted by length). Any step with one option
  is skipped (e.g. Salem PIF has one package; Group Training has no term).
- Choosing: set `#planId`, `#changedPlan=1`, call the frame's `wizardRefreshForm()` (what the
  inline onchange does). After reload, show the compact bar with the chosen plan.
- `None` / blank plan means the picker opens expanded. When the wizard opens with a plan
  already set (editing an existing service), show only the compact bar; nothing is changed
  unless staff click Change.

**Trainer + commission (Justin 2026-12-03: "I don't want them to really touch anything on
this page")**
- Only when the plan was just chosen in the picker (or Service Employee is still None), the
  picker continues after the plan reload with two more steps, each a **searchable
  employee list** (type-ahead over name, keyboard up/down/enter):
  **Trainer** (ABC "Service Employee") then **Commission** (ABC "Commissions").
- Commission defaults to the trainer picked (one tile: "Same as trainer"); staff can search
  someone else. One commission employee at 100% (no splits in v1).
- Employee list: the wizard frame's own DWR call
  `RecurringServiceRpc.getCommissionEmployees('All', '', {callback})` -> `[{id, name, abcCode,
  selectable}]` (315 rows at Salem; drop the `Select One` row and `selectable === false`).
  Read-only, verified live.
- Fill service employee: call the frame's `setServiceEmployeeCallback([id], [name])` (ABC's
  own callback from its find-employee dialog; sets `#employeeLink`, `#serviceEmployeeId`,
  `#serviceEmployeeName`). Builder: verify the service-employee id space matches the
  commission list ids (both are employee GUIDs; ABC's own dialog passes `serviceEmployee='1'`
  which may filter to service-capable staff) before relying on it; if not, load the list from
  ABC's find-employee RPC instead.
- Fill commission: `RecurringServiceRpc.startSetCommissions` (what opening ABC's dialog does),
  then `putCommissionEmployees(ids, '100', names)` -> `[message, label]`; on empty message set
  `#commission` html to label (ABC's callback). On message, show it in the picker and leave
  ABC's Commissions link visible as the fallback.
- Compact bar after all three: "Plan: X · Trainer: Y · Commission: Z" with Change buttons.
- Everything else ABC still shows (Campaign, later wizard steps) stays as ABC renders it.
- Unit tests alongside `plan-picker.test.js` for the name parser and step walk.
- Ships in the same kind of WCS ABC release (next version after PR 1).

## Left to the builder

- Exact copy on tiles/labels (keep short; sub-lines only where they help, as on the
  membership picker's payment step).
- Poll vs MutationObserver for the POS transition (poll matches existing code).
- File split (a new `pt-picker.js` module required by the preload is fine).

## Calls made (Claude's, for Justin to check)

- $0-due fallback fires on the next page after the PDF.
- 24h once-window, 2h armed expiry.
- Popup becomes a movable window; intro choice screen removed.
- Sell PT shows on every Services view, all roles.
- New trigger WCS ABC only; Portal app keeps the PDF trigger + dedupe.
- $0 fallback only when the agreement's due-today total was $0.
- Multi-member sale: popup for the primary member only.
- Existing service: compact bar only; Trainer/Commission never overwritten unless Change.
- Commission: one employee at 100%, defaults to the trainer.

# Receipt Logbook — Design

Date: 2026-12-11
Status: Built (migration 287 not yet applied)

## Problem

Purchase receipts live in wallets, glove boxes and email. When it is time to
reconcile the cards, reimburse someone, or answer an auditor, nobody can find
them. We want one digital receipt folder: snap it at the register, and it is
filed, searchable and visible to bookkeeping (Annette, Sally).

## Key decision: keep the photo, AND transcribe it

We do **not** replace receipts with a re-typed "clean" version. For tax and
audit purposes the original image is the evidence (the IRS accepts electronic
images of receipts when they are legible and accurate — Rev. Proc. 97-22); a
transcription on its own proves nothing and looks worse in an audit.

So every receipt is two things:

1. **The original image(s)** — stored untouched in a private bucket, SHA-256
   fingerprinted at upload, never overwritten.
2. **Structured details** — vendor, date, time, subtotal/tax/tip/total, card
   last 4, read automatically by Claude vision and confirmed by the person,
   plus the things only a person knows: business purpose, category, club, and
   whether it was the company card or their own money.

The details are an index over the image that makes sorting, filtering, totals
and CSV export possible. The image is the record.

## Who sees what

| Permission | Default | Can |
|---|---|---|
| `receipts` | lead and up | Snap/upload, see and fix **their own** receipts until reviewed, void their own submitted receipt with a reason |
| `receipts-accounting` | admin; Annette via per-person override (migration 287) | See **every** receipt from every person and club, edit, mark reviewed, mark reimbursed, void/restore, export CSV |

Both show in Admin → Roles & Permissions and the per-person overrides editor.
Sally has no portal account yet: create one, then toggle **Receipts —
Accounting** on in her overrides.

## Flow (phone first)

1. **Snap a receipt** (camera) or **Upload** (gallery / emailed PDF). Photos are
   shrunk to 2400px on the phone — small enough to upload fast, large enough
   that receipt print stays legible.
2. The server stores the file and creates a **draft** owned by the person.
3. The app asks the server to read it; blank fields fill in (never overwrites
   anything typed). Line items are kept for reference.
4. The person checks the numbers, picks *Paid with*, category, club, and types
   what it was for → **Submit**. Required: photo, vendor, date, total, category,
   paid with, business purpose. Drafts can be finished later ("Needs details").
5. Bookkeeping reviews, marks reimbursed (for "Personal" purchases), exports.

## Sorting and filtering

Sort by: newest/oldest purchase (date + time), recently uploaded, amount,
person, location, vendor. Lists are grouped under month / person / location
headings to match the sort.
Filter by: status (needs details, submitted, reviewed, to reimburse, void),
purchase-date range (this/last month, this/last year, custom), location
(incl. Corporate), person (accounting), category, free-text search.
Totals for the whole filtered set (count, $ total, $ owed for reimbursement)
sit above the list, and **Export CSV** exports exactly what is filtered.

## Audit protections

- Originals never overwritten; a page can only be removed while still a draft.
- The same exact file can't be logged twice (unique SHA-256).
- Likely duplicates (same vendor, day and total) are flagged on the receipt.
- Submitted receipts are never deleted — only voided, with a required reason;
  accounting can restore.
- Every action is appended to `receipt_events` (who, when, field before →
  after) and shown as the receipt's History.
- Staff FKs are `on delete set null` and names are snapshotted, so a receipt
  outlives the employee who logged it.
- Files are only ever served as 1-hour signed URLs; the bucket is private.
- CSV cells are escaped against spreadsheet formula injection.

## Implementation

- `auth/migrations/287_receipts.sql` — `receipts`, `receipt_files`,
  `receipt_events`, permission seeds.
- `auth/src/services/receipts/model.js` — pure rules (validation, permissions,
  merge, sort, CSV); `extract.js` — Claude vision read
  (`RECEIPT_EXTRACTION_MODEL`, default `claude-sonnet-5-5`). Tests in
  `model.test.js`.
- `auth/src/routes/receipts.js` — `/receipts` API. Storage bucket
  `receipt-files` is created on first upload.
- `portal/src/components/receipts/ReceiptsApp.jsx` — one responsive component
  used by the mobile app (Receipts tile) and desktop (tile + pin + custom-role
  board).

## Rollout

1. Apply migration 287 to Supabase `ybopxxydsuwlbwxiuzve`.
2. Redeploy `auth` and the portal. Needs `ANTHROPIC_API_KEY` (already set).
   `RECEIPTS_OCR_DISABLED=1` turns automatic reading off (manual entry still works).
3. Create Sally's account and grant **Receipts — Accounting**.

## Later (not built)

- Monthly "audit packet": a ZIP/PDF of every receipt image + the CSV for a month.
- Push the CSV straight into QuickBooks / the accountant's system.
- Card-statement matching (flag card charges with no receipt).
- Reminders for drafts left in "Needs details".

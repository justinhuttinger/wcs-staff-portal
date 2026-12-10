-- Training simulator PR 2: four Practice Front Desk missions (system 'abc').
-- Graded by services/training/checks.js (front desk check types). Product
-- names/prices come from inventory_items at attempt time, so none are here.
-- No schema change. Idempotent: `do nothing` keeps later edits to a mission.

insert into public.training_missions (key, system, title, sort, config) values
(
  'fd_checkin_barcode', 'abc', 'Check in with a key tag', 20,
  $json${
    "summary": "A member hands you their key tag. Check them in.",
    "prompt": "{{target.first_name}} hands you their key tag. The barcode is {{target.barcode}}. Check them in.",
    "hints": [
      "Type or scan the barcode into Club Check In on the right and press Enter.",
      "The barcode checks them in straight away. Check the photo and alerts on the Attended Check In page."
    ],
    "seed": { "members": [{ "ref": "target" }], "feed": 6, "extra_members": 8 },
    "checks": [
      { "id": "in", "type": "checked_in", "ref": "target", "weight": 60,
        "label": "Checked in the right member", "pass": "Checked in the member who handed you the tag.",
        "fail": "The member with that key tag was never checked in." },
      { "id": "only", "type": "no_wrong_checkins", "ref": "target", "weight": 40,
        "label": "Nobody else checked in", "pass": "No one else was checked in by mistake.",
        "fail": "Someone else was checked in. Every check-in counts on their visit history." }
    ]
  }$json$
),
(
  'fd_checkin_same_name', 'abc', 'Two members, same last name', 30,
  $json${
    "summary": "A member forgot their key tag, and other members share their last name.",
    "prompt": "{{target.first_name}} {{target.last_name}} forgot their key tag. Check them in, and make sure it is the right {{target.last_name}}.",
    "hints": [
      "Search their last name in Club Check In.",
      "More than one member has that last name. Match the first name before you pick.",
      "Then check the photo on the Attended Check In page before they head in."
    ],
    "seed": {
      "members": [
        { "ref": "target" },
        { "ref": "twin", "share_last_name_with": "target" },
        { "ref": "twin2", "share_last_name_with": "target" }
      ],
      "feed": 6, "extra_members": 6
    },
    "checks": [
      { "id": "in", "type": "checked_in", "ref": "target", "weight": 50,
        "label": "Checked in the right member", "pass": "You found the right member.",
        "fail": "The member at the desk was never checked in." },
      { "id": "only", "type": "no_wrong_checkins", "ref": "target", "weight": 50,
        "label": "Didn't check in the wrong person", "pass": "No mix-up with the other members who share the name.",
        "fail": "You checked in someone else with the same last name. Match the first name (and birth year if needed) before you pick." }
    ]
  }$json$
),
(
  'fd_pos_card_on_file', 'abc', 'Drink and snack on the card on file', 40,
  $json${
    "summary": "A member buys a drink and a snack and wants it on their card on file.",
    "prompt": "{{target.name}} wants a {{drink1.name}} and a {{snack1.name}}, charged to their card on file.",
    "hints": [
      "Go to Point Of Sale and search the member first.",
      "Add both items to the cart, check the total, then use Card on File."
    ],
    "seed": {
      "members": [{ "ref": "target" }], "feed": 6, "extra_members": 6,
      "products": [{ "ref": "drink1", "category": "Drinks" }, { "ref": "snack1", "category": "Snacks" }],
      "shelf": 18
    },
    "checks": [
      { "id": "items", "type": "sale_items", "items": [{ "ref": "drink1", "qty": 1 }, { "ref": "snack1", "qty": 1 }], "weight": 35,
        "label": "Rang up the right items", "pass": "One drink and one snack, exactly what they asked for.",
        "fail": "The cart didn't match what they asked for. Check the items and quantities before you charge." },
      { "id": "member", "type": "sale_member", "ref": "target", "weight": 25,
        "label": "Attached the member", "pass": "The sale is on the right member's account.",
        "fail": "Attach the right member before you ring it up. Card on File needs a member." },
      { "id": "tender", "type": "sale_tender", "tender": ["card_on_file"], "weight": 25,
        "label": "Charged the card on file", "pass": "Charged to the card on file like they asked.",
        "fail": "They asked for the card on file." },
      { "id": "once", "type": "one_sale", "weight": 15,
        "label": "Charged once", "pass": "One clean sale.",
        "fail": "Ring it up once. A second sale is a double charge." }
    ]
  }$json$
),
(
  'fd_pos_cash_change', 'abc', 'Cash sale with change', 50,
  $json${
    "summary": "A guest buys two drinks and pays with a $20 bill.",
    "prompt": "A guest (not a member) wants two {{drink1.name}}. They hand you a $20 bill.",
    "hints": [
      "No member needed for a guest.",
      "Use Pay, then Cash, and enter what they handed you, not the exact total.",
      "Read the change due back to them."
    ],
    "seed": {
      "feed": 6, "extra_members": 6,
      "products": [{ "ref": "drink1", "category": "Drinks", "max_price": 9.99 }],
      "shelf": 18
    },
    "checks": [
      { "id": "items", "type": "sale_items", "items": [{ "ref": "drink1", "qty": 2 }], "weight": 35,
        "label": "Rang up two drinks", "pass": "Two of the right drink.",
        "fail": "The cart should have exactly two of the drink they asked for." },
      { "id": "guest", "type": "sale_member", "ref": null, "weight": 15,
        "label": "Kept it off member accounts", "pass": "Guest sale, no member attached.",
        "fail": "This was a guest. Don't put the sale on a member's account." },
      { "id": "cash", "type": "cash_tendered", "amount": 20, "weight": 35,
        "label": "Entered the $20", "pass": "You entered the $20, so the register showed the right change.",
        "fail": "Enter the $20 they handed you (not Quick Cash) so the register shows the change to give back." },
      { "id": "once", "type": "one_sale", "weight": 15,
        "label": "Charged once", "pass": "One clean sale.",
        "fail": "Ring it up once. A second sale is a double charge." }
    ]
  }$json$
)
on conflict (key) do nothing;

notify pgrst, 'reload schema';

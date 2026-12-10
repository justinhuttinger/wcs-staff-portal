-- Training simulator: the practice front desk now copies the real register
-- 1:1, so the POS mission hints name the real buttons (Check Out, the
-- Payment Method list, the Sale Item commissions box, Find Member) and the
-- same-name check-in hint matches the Find Member flow.
-- Hints only. Idempotent: re-running sets the same text.

update public.training_missions
set config = jsonb_set(config, '{hints}', $json$[
  "Type their last name in Club Check In and press Enter. Find Member opens with everyone who has that last name.",
  "More than one member has that last name. Match the first name before you click Check In.",
  "Then check the photo and alerts on the Attended Check In page before they head in."
]$json$::jsonb)
where key = 'fd_checkin_same_name';

update public.training_missions
set config = jsonb_set(config, '{hints}', $json$[
  "Go to Point Of Sale. Type the member's last name in Search Member, press Enter, then click Select on the right row.",
  "Add each item: type it in Search UPC or Item, press Enter, then click the item name.",
  "When the Sale Item box opens, pick Front Desk and your own name as Employee, then Update.",
  "Click Check Out. Under Payment Method open the list next to Cash, choose Card on File, then Continue."
]$json$::jsonb)
where key = 'fd_pos_card_on_file';

update public.training_missions
set config = jsonb_set(config, '{hints}', $json$[
  "No member needed for a guest. If Find Member opens, close it with the X.",
  "Add the drink (Search UPC or Item, press Enter, click the item name), then set QTY to 2.",
  "Click Check Out, choose Cash, Continue, and enter what they handed you, not the exact total (not Quick Cash).",
  "Read the change due back to them."
]$json$::jsonb)
where key = 'fd_pos_cash_change';

notify pgrst, 'reload schema';

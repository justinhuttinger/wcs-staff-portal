-- Training simulator: practice ABC now walks the real sell-a-membership flow
-- (plan picker, Find Employee, Add Payment Card, signature pad, Save and Pay).
--   * Two new ABC missions: convert a prospect (Personal tab > Convert >
--     Convert to Primary Member) and rewrite a former member (Agreement tab >
--     Change Agreement > Rewrite). Both must update the same person, not add
--     a second member with the same name.
--   * fd_new_agreement gets its prompt and hints rewritten for the new flow.
-- Graded by services/training/checks.js. Everyone in these worlds is invented.
-- No schema change. Idempotent: inserts `do nothing`; the update only touches
-- fd_new_agreement while it still has the old hint text.

insert into public.training_missions (key, system, title, sort, config) values
(
  'fd_convert_prospect', 'abc', 'Convert a prospect', 92,
  $json${
    "summary": "A prospect from last week's tour is back to join month to month.",
    "prompt": "{{prospect.name}} is already in ABC as a prospect. They want the Single Month to Month plan on a credit card. Convert their prospect record (do not make a new member), have them sign, then take today's payment.",
    "hints": [
      "Find them in Find Member and open their record. On the Personal tab, use Convert, then Convert to Primary Member.",
      "Choose the plan: Single, then Month to Month, then Credit Card. Work each tab on the left until it has a green check. Read the red errors at the bottom left.",
      "On Agreement, scan a key tag into Barcode and find yourself with the magnifier next to Sales Person. On Billing Info, Add the card and Activate Terminal.",
      "Sign Agreement, walk every signature, Finished Signing, then Save and Pay. In Point Of Sale, Check Out and Pay with Terminal."
    ],
    "seed": { "members": [{ "ref": "prospect", "status": "prospect" }], "extra_prospects": 12, "extra_members": 8, "feed": 4 },
    "checks": [
      { "id": "saved", "type": "agreement_saved", "ref": "prospect", "plan": "monthly-m2m", "weight": 45,
        "label": "Converted the prospect", "pass": "Agreement saved on Single Month to Month on the prospect's own record.",
        "fail": "Use Convert on the prospect's Personal tab (not New Agreement) and pick Single, Month to Month, Credit Card." },
      { "id": "paid", "type": "agreement_paid", "ref": "prospect", "plan": "monthly-m2m", "tender": ["card"], "weight": 55,
        "label": "Took today's payment by card", "pass": "Dues and enrollment paid once by card.",
        "fail": "After Save and Pay, check out once in Point Of Sale and Pay with Terminal." }
    ]
  }$json$
),
(
  'fd_rewrite_former', 'abc', 'Rewrite a former member', 94,
  $json${
    "summary": "A member who cancelled last year wants to come back on a 1 year plan.",
    "prompt": "{{former.name}} cancelled last year and wants to rejoin on the Single 1 Year plan on a credit card. Rewrite their old agreement so their history stays on one record, have them sign, then take today's payment.",
    "hints": [
      "Find them in Find Member (they show as Cancelled) and open their record.",
      "Open the Agreement tab, then Change Agreement, then Rewrite.",
      "Choose Single, then 1 Year, then Credit Card, and work each tab until it has a green check.",
      "Sign Agreement, Finished Signing, Save and Pay, then Check Out and Pay with Terminal in Point Of Sale."
    ],
    "seed": { "members": [{ "ref": "former", "membership_type": "SINGLE", "status": "cancelled" }], "extra_former": 10, "extra_members": 8, "feed": 4 },
    "checks": [
      { "id": "saved", "type": "agreement_saved", "ref": "former", "plan": "monthly-12", "weight": 45,
        "label": "Rewrote the agreement", "pass": "Agreement saved on Single 1 Year on their old record.",
        "fail": "Use Change Agreement, Rewrite on their Agreement tab (not New Agreement) and pick Single, 1 Year, Credit Card." },
      { "id": "paid", "type": "agreement_paid", "ref": "former", "plan": "monthly-12", "tender": ["card"], "weight": 55,
        "label": "Took today's payment by card", "pass": "Paid once by card on the returning member.",
        "fail": "After Save and Pay, check out once in Point Of Sale and Pay with Terminal." }
    ]
  }$json$
)
on conflict (key) do nothing;

update public.training_missions
set config = replace(config::text, 'Monthly 12 Month', 'Single 1 Year')::jsonb
  || jsonb_build_object(
       'prompt', '{{walkin.name}} toured yesterday and wants to join on the Single 1 Year plan. Write up the New Agreement with their details, have them sign, then take today''s payment by card on the terminal.',
       'hints', jsonb_build_array(
         'Open New Agreement from the person icon in the top bar (or More). Choose Single, then 1 Year, then Credit Card.',
         'Work down the tabs on the left until each has a green check. Use their real name: {{walkin.first_name}} {{walkin.last_name}}. Red errors at the bottom left say what is missing.',
         'On Agreement, scan a key tag into Barcode and find yourself with the magnifier next to Sales Person. On Billing Info, Add the card and Activate Terminal.',
         'Sign Agreement, walk every signature, Finished Signing, then Save and Pay. In Point Of Sale, Check Out and Pay with Terminal.'
       ))
where key = 'fd_new_agreement'
  and config->'hints'->>2 like '%choose Credit Card and Continue%';

notify pgrst, 'reload schema';

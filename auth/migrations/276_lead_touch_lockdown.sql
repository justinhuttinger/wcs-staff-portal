-- 276_lead_touch_lockdown.sql
--
-- Records what was applied to prod alongside 273-275 on 2026-12-09:
-- Supabase grants anon/authenticated on new public objects, and a view runs
-- with its owner's rights (skipping RLS), so v_lead_touches_to_push would have
-- exposed lead contact details through the anon key. Service role only.
-- (Already applied in prod with 273/275; re-running is harmless.)

alter view public.v_lead_touches_to_push set (security_invoker = true);
revoke all on public.lead_touches from anon, authenticated;
revoke all on public.v_lead_touches_to_push from anon, authenticated;
revoke execute on function public.refresh_lead_touch_outcomes(date) from public, anon, authenticated;

notify pgrst, 'reload schema';

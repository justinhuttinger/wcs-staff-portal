-- Training tile: owner only while the practice ABC and GHL are being built.
-- 284 turned it on for every built-in role. Turn it off for every role and
-- give it back to Justin Huttinger alone with a per-person override.
-- To open it to everyone later, set role_tool_visibility.visible back to true
-- for those roles (Admin > Roles), and the override can stay.
-- Idempotent.

update public.role_tool_visibility
set visible = false
where tool_key = 'training';

insert into public.staff_permission_overrides (staff_id, perm_key, visible)
select s.id, 'training', true
from public.staff s
where s.first_name = 'Justin' and s.last_name = 'Huttinger'
on conflict (staff_id, perm_key) do update set visible = true;

notify pgrst, 'reload schema';

-- Step 2 of 2. Apply only once the code that reads my_applications is live.
--
-- Candidates now read through my_applications, withdraw through
-- withdraw_my_application(), and apply, hide and self-report through the
-- site's server. The applications table itself is for the office.
--
-- To undo: recreate these three policies from 20260504000003 and later.

drop policy "Applications: candidate read own" on public.applications;
drop policy "Applications: candidate withdraw" on public.applications;
drop policy "Applications: candidate insert" on public.applications;

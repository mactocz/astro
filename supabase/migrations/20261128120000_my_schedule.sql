-- An employee's own schedule (S-11). public.my_schedule(p_since) is the one way an employee reads their shifts: one row
-- for each of the caller's own assignments in the approved schedules they are on the roster of and that start on p_since
-- or later, and exactly one row with a null day, name and hours for such a schedule without any. No table gets a policy or
-- a grant for employees, so a token that bypasses the app still reads none of them. The rows come in no promised order:
-- the app sorts them.
-- non-obvious: security definer, the third function of the project that is (after mark_account_active and
-- approve_schedule), because the tables of a schedule are the planner's: a policy for employees would open whole rows (the
-- label of a schedule, the other people of its roster, and the findings of schedule_approvals, whose reasons name the kind
-- of an absence, sick leave included). It therefore bypasses RLS, so every limit is in its body: the caller has the role
-- employee, the employee row is the one linked to auth.uid() and the schedule is approved. A planner, an account without a
-- role and an account that no employee row is linked to get no row and no error. search_path is empty, so every name below
-- is schema-qualified.
-- It deliberately returns no label, no other person, no staffing, no worked hours or norm, and of schedule_approvals only
-- approved_at (not the findings, the confirmed keys, the counts or the approver).
-- The name and the hours of a shift come from schedule_approval_shifts, the copy made by the approval, never from shifts:
-- editing the dictionary later does not change what the employee sees. The assignments are the live rows, which no session
-- changes once the schedule is approved.
create function public.my_schedule(p_since date)
returns table (
  schedule_id uuid,
  start_date date,
  approved_at timestamptz,
  day_offset smallint,
  shift_name text,
  start_minute smallint,
  end_minute smallint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    schedule.id,
    schedule.start_date,
    approval.approved_at,
    assignment.day_offset,
    shift.name,
    shift.start_minute,
    shift.end_minute
  from public.employees as employee
  join public.schedule_employees as roster on roster.employee_id = employee.id
  join public.schedules as schedule on schedule.id = roster.schedule_id
  join public.schedule_approvals as approval on approval.schedule_id = schedule.id
  left join public.schedule_assignments as assignment
    on assignment.schedule_id = roster.schedule_id and assignment.employee_id = roster.employee_id
  left join public.schedule_approval_shifts as shift
    on shift.schedule_id = assignment.schedule_id and shift.shift_id = assignment.shift_id
  where (select public.current_app_role()) = 'employee'
    and employee.user_id = (select auth.uid())
    and schedule.status = 'approved'
    and schedule.start_date >= p_since
$$;

-- non-obvious: Postgres grants execute on a new function to PUBLIC, and Supabase default privileges also grant it to anon.
-- That matters more for a security definer function, so both are revoked and only signed-in callers keep execute.
revoke execute on function public.my_schedule(date) from public, anon;
grant execute on function public.my_schedule(date) to authenticated;

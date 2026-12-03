-- The decision about a leave request (S-15). The planner approves or rejects a vacation that waits. The decision is final,
-- and the function below is the one way to write it: still no session has a grant on status. A leave request, waiting or
-- decided, is from now on neither changed (its type and its days) nor removed by the planner.
-- Two terms are used here and in the app. A request that waits (as since S-14) is a vacation with the status requested. A
-- leave request, waiting or decided, is a vacation that waits or that the employee entered (reported_by employee). A leave
-- the planner entered (reported_by planner, approved) is no request: it is changed and removed as before, and so is every
-- sick leave and other absence, whoever entered it. As before, the rules are kept here and not only by the app. No policy,
-- grant or column is added or changed.

-- Approves or rejects the request p_absence_id that waits: it changes the status and nothing else, so reported_by stays
-- 'employee' and the triggers on updates let the write through. Errors, in this order: 42501 not a planner, PT422 a
-- decision that is neither approved nor rejected (null included), PT404 no such absence, PT409 not a request that waits
-- (PostgREST answers PTxyz with HTTP status xyz).
-- non-obvious: security definer, the sixth function of the project that is, because no session may write status. It
-- therefore bypasses RLS, so the role check is its first statement. The row is locked by the first read: a second decision
-- and a removal by the employee wait for this one, and one that waits for them sees what they did.
create function public.decide_leave_request(p_absence_id uuid, p_decision text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_status text;
begin
  if not public.is_planner() then
    raise exception using
      errcode = '42501',
      message = 'decide_leave_request: only a planner can decide about a leave request';
  end if;
  -- non-obvious: for a null decision `not in` gives null, which `if` takes for false, so null is asked about by itself.
  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise sqlstate 'PT422' using message = 'decide_leave_request: the decision must be approved or rejected';
  end if;

  select absence.type, absence.status
  into v_type, v_status
  from public.absences as absence
  where absence.id = p_absence_id
  for update;

  if not found then
    raise sqlstate 'PT404' using message = 'decide_leave_request: absence not found';
  end if;
  if v_type <> 'vacation' or v_status <> 'requested' then
    raise sqlstate 'PT409' using message = 'decide_leave_request: not a leave request that waits for a decision';
  end if;

  update public.absences as absence set status = p_decision where absence.id = p_absence_id;
end;
$$;

-- non-obvious: PostgreSQL grants execute on a new function to PUBLIC, and Supabase default privileges also grant it to
-- anon. That matters more for a security definer function, so both are revoked and only signed-in callers keep execute.
revoke execute on function public.decide_leave_request(uuid, text) from public, anon;
grant execute on function public.decide_leave_request(uuid, text) to authenticated;

-- The lock of S-14 held a request only until it was decided, and only against a change. The one below takes its place: it
-- holds a decided request too, and it refuses the removal. Otherwise a decided leave could be turned into something the
-- employee did not ask for (a rejected one changed into a sick leave would stay rejected, and the rules would skip it), or
-- disappear from the list of the employee with no trace.
drop trigger absences_keep_pending_requests on public.absences;
drop function public.absences_keep_pending_requests();

-- non-obvious: triggers and not policies. A policy would turn a refused delete into one that touches no row without an
-- error, which the app reads as "removed already".
-- Only a planner is stopped (the when clauses below). The service-role key (the cascade from employees, the cleanup of the
-- smoke test) and a statement in the SQL editor have no planner role, and employees are held back by their own policies.
create function public.absences_keep_leave_requests()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- PostgREST answers PTxyz with the HTTP status xyz.
  raise exception 'absences: a leave request cannot be changed or removed'
    using errcode = 'PT409';
end;
$$;

-- A save that changes none of the three goes through, and so does a change of the status alone (the decision above).
create trigger absences_keep_leave_requests_on_update
  before update on public.absences
  for each row
  when (
    public.is_planner()
    and old.type = 'vacation'
    and (old.status = 'requested' or old.reported_by = 'employee')
    and (old.type, old.start_date, old.end_date) is distinct from (new.type, new.start_date, new.end_date)
  )
  execute function public.absences_keep_leave_requests();

create trigger absences_keep_leave_requests_on_delete
  before delete on public.absences
  for each row
  when (public.is_planner() and old.type = 'vacation' and (old.status = 'requested' or old.reported_by = 'employee'))
  execute function public.absences_keep_leave_requests();

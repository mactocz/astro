-- Leave requests of employees (S-14). A linked employee asks for leave that starts today or later: a vacation that waits
-- for the decision of the planner. A request is exactly that, the type vacation with the status requested; a requested
-- absence of another type is not one. The employee may remove a request while it does not start before today and changes
-- nothing, and the planner may remove one but not change its type or its days before the decision (S-15, which adds the
-- write of the status). As with the reports of S-13, every limit is kept here and not only by the app, and "today" is the
-- day in Europe/Warsaw. No column and no grant is added.

-- The status of a request comes from the database. A vacation of an employee gets 'requested' before it is stored; an entry
-- of the planner and one of the service-role key stay as they are.
-- non-obvious: a trigger and not a grant on status, because a grant is one for every signed-in user and would let the
-- planner write the column as well. A before trigger runs before the with check of the policies, so the insert policy
-- below sees 'requested'.
create function public.absences_mark_vacation_requested()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.status := 'requested';
  return new;
end;
$$;

create trigger absences_mark_vacation_requested
  before insert on public.absences
  for each row
  when (public.current_app_role() = 'employee' and new.type = 'vacation')
  execute function public.absences_mark_vacation_requested();

-- An employee still inserts only for their own row, as the one who entered it and from today on. What is new is the second
-- pair of type and status: a vacation, which has to be a request. A sick leave and another absence stay approved at once.
drop policy "employee can insert own absences" on public.absences;
create policy "employee can insert own absences" on public.absences
  for insert to authenticated
  with check (
    (select public.current_app_role()) = 'employee'
    and employee_id in (select id from public.employees where user_id = (select auth.uid()))
    and (
      (type in ('sick_leave', 'other') and status = 'approved')
      or (type = 'vacation' and status = 'requested')
    )
    and reported_by = 'employee'
    and start_date >= (now() at time zone 'Europe/Warsaw')::date
  );

-- What the planner entered or corrected stays, and so does a report or a request that started before today. A request may
-- be withdrawn; a leave that was decided (approved or rejected) may not, although the employee asked for it.
drop policy "employee can delete own absences" on public.absences;
create policy "employee can delete own absences" on public.absences
  for delete to authenticated
  using (
    (select public.current_app_role()) = 'employee'
    and employee_id in (select id from public.employees where user_id = (select auth.uid()))
    and reported_by = 'employee'
    and start_date >= (now() at time zone 'Europe/Warsaw')::date
    and (type <> 'vacation' or status = 'requested')
  );

-- The limit of ten that have not ended is now one for the leave requests and one for the other reports, so that neither
-- uses up the other. For a vacation only the requests count, so a decision frees its place; for a sick leave or another
-- absence every report that is not a vacation counts, whatever its status. The rest is as in the migration of S-13 (the
-- advisory lock, the count that also sees the rows of the same insert, security invoker), and its trigger stays.
-- non-obvious: the group is chosen by new.type and not by new.status. Before triggers of one event fire in the order of
-- their names, so this one runs before absences_mark_vacation_requested, and a new vacation still has the default status
-- here.
create or replace function public.absences_limit_employee_reports()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('public.absences:' || new.employee_id::text, 0));

  if (
    select count(*)
    from public.absences as absence
    where absence.employee_id = new.employee_id
      and absence.reported_by = 'employee'
      and absence.end_date >= (now() at time zone 'Europe/Warsaw')::date
      and (
        (new.type = 'vacation' and absence.type = 'vacation' and absence.status = 'requested')
        or (new.type <> 'vacation' and absence.type <> 'vacation')
      )
  ) >= 10 then
    -- PostgREST answers PTxyz with the HTTP status xyz.
    raise exception 'absences: an employee may have at most 10 reported absences that have not ended'
      using errcode = 'PT429';
  end if;

  return new;
end;
$$;

-- A request stays as it was asked until it is decided: the planner may remove it, but a change of its type or of one of its
-- days is refused. Otherwise the decision would be about something the employee did not ask for, and
-- absences_planner_takes_over would take the row over, so the employee could no longer withdraw it. A save that changes
-- none of the three goes through, and so does a change of the status alone (the decision of S-15).
create function public.absences_keep_pending_requests()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- PostgREST answers PTxyz with the HTTP status xyz.
  raise exception 'absences: a leave request that waits for a decision cannot be changed'
    using errcode = 'PT409';
end;
$$;

create trigger absences_keep_pending_requests
  before update on public.absences
  for each row
  when (
    public.is_planner()
    and old.type = 'vacation'
    and old.status = 'requested'
    and (old.type, old.start_date, old.end_date) is distinct from (new.type, new.start_date, new.end_date)
  )
  execute function public.absences_keep_pending_requests();

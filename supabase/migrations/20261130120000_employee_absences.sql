-- Absences that employees report themselves (S-13). A linked employee reads their own absences, reports a sick leave or
-- another absence that starts today or later, and removes such a report again while it does not start before today. A
-- report needs no decision of the planner: it is approved at once and counts in the rules like an entry of the planner.
-- The employee changes nothing (a correction is removing the report and adding another), and leave is not reported here.
-- This is the first write to the database with the token of an employee, so every limit is kept here and not only by the
-- app. "Today" is the day in Europe/Warsaw, as the app takes it, not the day of the server's time zone.
-- non-obvious: policies and not a security definer function, because it is one table with no column to hide from its
-- owner, and a definer function would bypass row level security and hold all of the protection in its own body.

-- Who entered a row. A correction by the planner takes a report over (see the second trigger below).
-- non-obvious: the column is added with a constant default first, which gives every existing row 'planner' (only planners
-- have written the table so far), and gets its real default afterwards. That one looks at the caller: 'employee' for a
-- session with the role employee and 'planner' for everyone else, the service-role key included (its token has no
-- app_metadata, so current_app_role() is null for it). No grant of insert or update names the column, so no session
-- writes it: a write that does is refused with a permission error (42501).
alter table public.absences add column reported_by text not null default 'planner';
alter table public.absences
  alter column reported_by set default case when public.current_app_role() = 'employee' then 'employee' else 'planner' end;
alter table public.absences add constraint absences_reported_by_valid check (reported_by in ('planner', 'employee'));

-- Employee: only the rows of the employee row that is linked to their account (the pattern at the end of the role helpers
-- migration; absences has no user_id, so ownership goes through employees.user_id). The role check keeps out an account
-- without a role although a row is linked to it. The grants of S-07 are those of every signed-in user, so these policies
-- are all that holds an employee back. There is deliberately no update policy.
create policy "employee can select own absences" on public.absences
  for select to authenticated
  using (
    (select public.current_app_role()) = 'employee'
    and employee_id in (select id from public.employees where user_id = (select auth.uid()))
  );

create policy "employee can insert own absences" on public.absences
  for insert to authenticated
  with check (
    (select public.current_app_role()) = 'employee'
    and employee_id in (select id from public.employees where user_id = (select auth.uid()))
    and type in ('sick_leave', 'other')
    and status = 'approved'
    and reported_by = 'employee'
    and start_date >= (now() at time zone 'Europe/Warsaw')::date
  );

-- What the planner entered or corrected stays, and so does a report that started before today.
create policy "employee can delete own absences" on public.absences
  for delete to authenticated
  using (
    (select public.current_app_role()) = 'employee'
    and employee_id in (select id from public.employees where user_id = (select auth.uid()))
    and reported_by = 'employee'
    and start_date >= (now() at time zone 'Europe/Warsaw')::date
  );

-- An employee holds at most 10 reports that have not ended. The read of the absences that feeds the rule check refuses an
-- answer that reaches 1000 rows (max_rows of PostgREST), so without a limit one account could write enough rows to switch
-- the check off for the planner. Entries of the planner and reports that have ended do not count.
-- non-obvious: the advisory lock, held until the end of the transaction, makes two reports for one person wait for each
-- other, so that both cannot count nine. The count is a statement of its own after the lock in a volatile function, so it
-- sees what the transaction waited for has committed, and also the rows that the same statement inserted before this one:
-- an insert of many rows cannot step over the limit.
-- non-obvious: security invoker. A before trigger runs before the with check of the policies, so it runs for the id of
-- somebody else as well: the caller sees no row of that person, the trigger lets it pass and the policy refuses it.
create function public.absences_limit_employee_reports()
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
  ) >= 10 then
    -- PostgREST answers PTxyz with the HTTP status xyz.
    raise exception 'absences: an employee may have at most 10 reported absences that have not ended'
      using errcode = 'PT429';
  end if;

  return new;
end;
$$;

create trigger absences_limit_employee_reports
  before insert on public.absences
  for each row
  when (public.current_app_role() = 'employee')
  execute function public.absences_limit_employee_reports();

-- A correction by the planner takes a report over: once the planner changes its type or one of its days, the row counts
-- as entered by the planner, so the employee cannot remove it and with it the correction. A save that changes none of the
-- three leaves the row as it was.
create function public.absences_planner_takes_over()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.reported_by := 'planner';
  return new;
end;
$$;

create trigger absences_planner_takes_over
  before update on public.absences
  for each row
  when (
    public.is_planner()
    and (old.type, old.start_date, old.end_date) is distinct from (new.type, new.start_date, new.end_date)
  )
  execute function public.absences_planner_takes_over();

-- Schedule versions (S-12). A change of an approved schedule is a new version: a copy of it as a draft, which the planner
-- corrects and then approves or discards. The versions of one schedule share series_id and are numbered 1, 2, 3 and so
-- on; schedules made on their own have series of their own, also when they cover the same days. The current version of a
-- series is its approved one with the highest number, and an approved one below it is superseded. The database keeps these
-- rules, not only the app:
-- * series_id and version are written by no session: S-08 narrowed insert and update of schedules to start_date and label
--   and no grant is added here, so the two functions below are the only way to make and to drop a version 2 and up;
-- * a series holds each number once and at most one draft;
-- * the start date of a version 2 and up cannot change;
-- * my_schedule gives an employee the current version of a series only.
-- non-obvious: every existing schedule becomes a series of its own with version 1, so nothing visible changes. The default
-- of series_id is volatile, so PostgreSQL evaluates it for each existing row and no two rows share a series.

alter table public.schedules add column series_id uuid not null default gen_random_uuid();
alter table public.schedules add column version integer not null default 1;
alter table public.schedules add constraint schedules_version_valid check (version >= 1);
-- Its index also serves the lookups of the versions of a series (the functions and the view below).
alter table public.schedules add constraint schedules_series_version_unique unique (series_id, version);
create unique index schedules_series_draft_idx on public.schedules (series_id) where status = 'draft';

-- A version corrects the same days, so its start date stays; another week is a new schedule. The first version is an
-- ordinary draft and may move. non-obvious: a session never reaches this trigger for an approved version, because the
-- update policy of S-08 hides its row first, so save_schedule still answers PT423 for it.
create function public.schedules_keep_version_start_date()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'schedules: the start date of a version cannot change'
    using errcode = 'PT422';
end;
$$;

create trigger schedules_keep_version_start_date
  before update of start_date on public.schedules
  for each row
  when (old.version > 1 and old.start_date is distinct from new.start_date)
  execute function public.schedules_keep_version_start_date();

-- Makes the next version of a schedule: a draft with the start date, label, staffing, roster and assignments (their source
-- included) of the current version p_schedule_id, without its findings and approval record. Returns the id of the draft.
-- Errors, in this order: 42501 not a planner, PT404 no such schedule, PT412 the schedule is not the current version of its
-- series (a draft is not one either), PT409 the series has a draft already, whose id is in detail (PostgREST answers PTxyz
-- with HTTP status xyz and returns detail as details).
-- non-obvious: security definer, the fourth function of the project that is, because no session may write series_id or
-- version. It therefore bypasses RLS, so the role check is its first statement.
create function public.create_schedule_version(p_schedule_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_series_id uuid;
  v_status text;
  v_version integer;
  v_draft_id uuid;
  v_new_id uuid;
begin
  if not public.is_planner() then
    raise exception using errcode = '42501', message = 'Only a planner can create a schedule version';
  end if;

  -- The series of a row never changes, so it may be read before the lock. An unknown id gives null, which locks nothing.
  select schedule.series_id
  into v_series_id
  from public.schedules as schedule
  where schedule.id = p_schedule_id;

  -- Every row of the series is locked, in the order of id, so a second call, an approval and a discard in this series wait
  -- for each other. non-obvious: the status and the draft are read after the lock, by statements of their own, each with a
  -- new snapshot: they see what the transaction that was waited for has committed (a new draft, an approval, a discard).
  perform 1
  from public.schedules as schedule
  where schedule.series_id = v_series_id
  order by schedule.id
  for update;

  select schedule.status, schedule.version
  into v_status, v_version
  from public.schedules as schedule
  where schedule.id = p_schedule_id;

  if not found then
    raise sqlstate 'PT404' using message = 'Schedule not found';
  end if;

  if v_status <> 'approved' or exists (
    select 1
    from public.schedules as later
    where later.series_id = v_series_id and later.status = 'approved' and later.version > v_version
  ) then
    raise sqlstate 'PT412' using message = 'Not the current version of the schedule';
  end if;

  select schedule.id
  into v_draft_id
  from public.schedules as schedule
  where schedule.series_id = v_series_id and schedule.status = 'draft';

  if found then
    raise sqlstate 'PT409' using message = 'A draft version exists already', detail = v_draft_id::text;
  end if;

  -- The source is the current version and there is no draft, so the next number is free.
  insert into public.schedules (start_date, label, series_id, version)
  select schedule.start_date, schedule.label, schedule.series_id, schedule.version + 1
  from public.schedules as schedule
  where schedule.id = p_schedule_id
  returning id into v_new_id;

  -- The staffing comes first, the order in which approve_schedule locks the tables.
  insert into public.schedule_staffing (schedule_id, shift_id, day_offset, required_count)
  select v_new_id, staffing.shift_id, staffing.day_offset, staffing.required_count
  from public.schedule_staffing as staffing
  where staffing.schedule_id = p_schedule_id;

  insert into public.schedule_employees (schedule_id, employee_id)
  select v_new_id, roster.employee_id
  from public.schedule_employees as roster
  where roster.schedule_id = p_schedule_id;

  insert into public.schedule_assignments (schedule_id, shift_id, day_offset, employee_id, source)
  select v_new_id, assignment.shift_id, assignment.day_offset, assignment.employee_id, assignment.source
  from public.schedule_assignments as assignment
  where assignment.schedule_id = p_schedule_id;

  return v_new_id;
end;
$$;

-- Drops a draft that is a new version (2 and up) with its staffing, roster and assignments. The approved versions of the
-- series stay as they are, and the next draft gets the same number. Errors, in this order: 42501 not a planner, PT404 no
-- such schedule, PT423 approved already, PT422 the first version of a series (an original schedule, which stays).
-- non-obvious: security definer, the fifth function of the project that is, because no session may delete a schedule. It
-- bypasses RLS, which would let it delete an approved one too, so the role check is its first statement and the row is
-- locked by the first read: a discard that waits for a running approval reads the new status and ends in PT423.
create function public.discard_schedule_version(p_schedule_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_version integer;
begin
  if not public.is_planner() then
    raise exception using errcode = '42501', message = 'Only a planner can discard a schedule version';
  end if;

  select schedule.status, schedule.version
  into v_status, v_version
  from public.schedules as schedule
  where schedule.id = p_schedule_id
  for update;

  if not found then
    raise sqlstate 'PT404' using message = 'Schedule not found';
  end if;
  if v_status <> 'draft' then
    raise sqlstate 'PT423' using message = 'Schedule is approved';
  end if;
  if v_version = 1 then
    raise sqlstate 'PT422' using message = 'Only a new version can be discarded';
  end if;

  -- The staffing goes first, as in save_schedule and in the order in which approve_schedule locks the tables. The cascades
  -- of the cells and the roster remove the assignments.
  delete from public.schedule_staffing as staffing where staffing.schedule_id = p_schedule_id;
  delete from public.schedule_employees as roster where roster.schedule_id = p_schedule_id;
  delete from public.schedules as schedule where schedule.id = p_schedule_id;
end;
$$;

-- non-obvious: PostgreSQL grants execute on a new function to PUBLIC, and Supabase default privileges also grant it to
-- anon. That matters more for a security definer function, so both are revoked and only signed-in callers keep execute.
revoke execute on function public.create_schedule_version(uuid) from public, anon;
grant execute on function public.create_schedule_version(uuid) to authenticated;
revoke execute on function public.discard_schedule_version(uuid) from public, anon;
grant execute on function public.discard_schedule_version(uuid) to authenticated;

-- The employee's own schedule of S-11, now by series. A series counts when the caller was on the roster of any of its
-- approved versions that start on p_since or later, and what is returned is its current version only: one row for each of
-- the caller's own assignments in it, exactly one row with a null day, name and hours when they have none, and that row has
-- on_roster false when the current version does not have them on its roster at all. changed is true for a version 2 and up.
-- A draft is never read. The rows come in no promised order: the app sorts them.
-- non-obvious: the older versions are left out here and not in the app, because a person removed from the new version has
-- no row of it to tell the app that the old one no longer holds, and a call that bypasses the app must not get it either.
-- It stays security definer and therefore bypasses RLS, so every limit is in its body: the caller has the role employee,
-- the employee row is the one linked to auth.uid() and the schedules are approved. A planner, an account without a role
-- and an account that no employee row is linked to get no row and no error. search_path is empty, so every name below is
-- schema-qualified.
-- It deliberately returns no label, no other person, no staffing, no worked hours or norm, and of schedule_approvals only
-- approved_at. The name and the hours of a shift come from schedule_approval_shifts, the copy made by the approval, never
-- from shifts.
-- A change of the result type needs a drop, which also removes the grants, so they are made again below.
drop function public.my_schedule(date);

create function public.my_schedule(p_since date)
returns table (
  schedule_id uuid,
  start_date date,
  approved_at timestamptz,
  day_offset smallint,
  shift_name text,
  start_minute smallint,
  end_minute smallint,
  changed boolean,
  on_roster boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  -- The series of the caller, each once: they were on the roster of at least one of its approved versions.
  with mine as (
    select distinct employee.id as employee_id, schedule.series_id
    from public.employees as employee
    join public.schedule_employees as roster on roster.employee_id = employee.id
    join public.schedules as schedule on schedule.id = roster.schedule_id
    where (select public.current_app_role()) = 'employee'
      and employee.user_id = (select auth.uid())
      and schedule.status = 'approved'
      and schedule.start_date >= p_since
  )
  select
    schedule.id,
    schedule.start_date,
    approval.approved_at,
    assignment.day_offset,
    shift.name,
    shift.start_minute,
    shift.end_minute,
    schedule.version >= 2,
    roster.employee_id is not null
  from mine
  join public.schedules as schedule on schedule.series_id = mine.series_id
  join public.schedule_approvals as approval on approval.schedule_id = schedule.id
  left join public.schedule_employees as roster
    on roster.schedule_id = schedule.id and roster.employee_id = mine.employee_id
  left join public.schedule_assignments as assignment
    on assignment.schedule_id = roster.schedule_id and assignment.employee_id = roster.employee_id
  left join public.schedule_approval_shifts as shift
    on shift.schedule_id = assignment.schedule_id and shift.shift_id = assignment.shift_id
  where schedule.status = 'approved'
    and not exists (
      select 1
      from public.schedules as later
      where later.series_id = schedule.series_id and later.status = 'approved' and later.version > schedule.version
    )
$$;

revoke execute on function public.my_schedule(date) from public, anon;
grant execute on function public.my_schedule(date) to authenticated;

-- The list gets the number of the version and whether a later approved one has superseded it, added at the end (create or
-- replace allows no other change).
-- non-obvious: the option is given again, because create or replace resets the options of a view to the ones it lists, and
-- without security_invoker the view would bypass row level security.
create or replace view public.schedule_summaries
with (security_invoker = true)
as
select
  schedule.id,
  schedule.start_date,
  schedule.label,
  schedule.created_at,
  (
    select count(*)
    from public.schedule_employees as roster
    where roster.schedule_id = schedule.id
  )::int as employee_count,
  (
    select coalesce(sum(staffing.required_count), 0)
    from public.schedule_staffing as staffing
    where staffing.schedule_id = schedule.id
  )::int as total_required,
  schedule.status,
  (
    select approval.approved_at
    from public.schedule_approvals as approval
    where approval.schedule_id = schedule.id
  ) as approved_at,
  schedule.version,
  (
    schedule.status = 'approved'
    and exists (
      select 1
      from public.schedules as later
      where later.series_id = schedule.series_id and later.status = 'approved' and later.version > schedule.version
    )
  ) as superseded
from public.schedules as schedule;

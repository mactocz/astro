-- The confirmation of a removal is bound to the set of assignments it is about. Until now save_schedule took a flag
-- (p_confirm_removals): a planner who was asked about N assignments and said yes also removed whatever another session had
-- added to those cells and people since, and an assignment could arrive between the count and the delete. Two changes:
-- * the sixth parameter is the token of a set, p_removal_token text, in place of the flag. When the save would remove
--   assignments and the token is not that of exactly those (null included), the function raises PT409 with the message
--   'Assignments would be removed', the count as text in detail and the token of the set in hint, which rolls the whole
--   call back. PostgREST answers 409 and returns them as details and hint. The caller asks the planner and calls again with
--   that token; a set that has changed in the meantime has another one, also when its size is the same. The token is
--   looked at only when there is something to remove, so a save that went through once goes through again;
-- * the grid, the roster and the assignments are locked against writes before the count (reads go on) until the end of
--   the transaction, so what is counted is what is deleted. Writes to these tables, of any schedule, wait meanwhile.
-- The token is the md5 of the keys of the assignments (shift/day/person) in a fixed order. It names a set and is no secret
-- or signature: a planner may remove any assignment of a draft anyway.
-- non-obvious: the lock comes after the PT404 / PT423 check, so that a caller with no right to the schedule never takes it,
-- and it names the tables in the order in which approve_schedule locks them: another order could deadlock with the
-- approval of another schedule. The function stays security invoker; what lets a session lock a table in this mode is its
-- delete grant on each of the three (a grant on a column would not).
-- Everything else is the function of S-08. Replacing its signature needs a drop: create or replace cannot change the type
-- of a parameter, and a second overload would stay callable with the flag. The drop removes the grants, so they are made
-- again below.

drop function public.save_schedule(uuid, date, text, jsonb, jsonb, boolean);

create function public.save_schedule(
  p_schedule_id uuid,
  p_start_date date,
  p_label text,
  p_staffing jsonb,
  p_employee_ids jsonb,
  p_removal_token text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_schedule_id uuid;
  v_removed bigint;
  v_token text;
begin
  if p_schedule_id is null then
    insert into public.schedules (start_date, label)
    values (p_start_date, p_label)
    returning id into v_schedule_id;
  else
    update public.schedules
    set start_date = p_start_date, label = p_label
    where id = p_schedule_id
    returning id into v_schedule_id;

    -- The SQLSTATE PT404 is mapped by PostgREST to HTTP status 404, PT423 to 423.
    if v_schedule_id is null then
      if not public.schedule_is_draft(p_schedule_id) then
        raise sqlstate 'PT423' using message = 'Schedule is approved';
      end if;
      raise sqlstate 'PT404' using message = 'Schedule not found';
    end if;

    lock table public.schedule_staffing, public.schedule_employees, public.schedule_assignments
      in share row exclusive mode;

    -- The count and the token come before the first delete, and the exception undoes the update above. A text from
    -- jsonb_array_elements_text is cast to uuid to be compared with the uuid column; not exists, unlike not in, does
    -- not go wrong on a null element.
    select count(*),
      md5(string_agg(
        assignment.shift_id || '/' || assignment.day_offset || '/' || assignment.employee_id, ','
        order by assignment.shift_id, assignment.day_offset, assignment.employee_id
      ))
    into v_removed, v_token
    from public.schedule_assignments as assignment
    where assignment.schedule_id = v_schedule_id
      and (
        not exists (
          select 1
          from jsonb_to_recordset(p_staffing) as cell ("shiftId" uuid, "dayOffset" smallint)
          where cell."shiftId" = assignment.shift_id and cell."dayOffset" = assignment.day_offset
        )
        or not exists (
          select 1
          from jsonb_array_elements_text(p_employee_ids) as person (employee_id)
          where person.employee_id::uuid = assignment.employee_id
        )
      );

    -- The SQLSTATE PT409 is mapped by PostgREST to HTTP status 409.
    if v_removed > 0 and p_removal_token is distinct from v_token then
      raise sqlstate 'PT409' using message = 'Assignments would be removed',
        detail = v_removed::text, hint = v_token;
    end if;

    -- The deletes come before the inserts below. The cascade of the foreign keys removes the assignments of what is
    -- deleted here.
    delete from public.schedule_staffing as staffing
    where staffing.schedule_id = v_schedule_id
      and not exists (
        select 1
        from jsonb_to_recordset(p_staffing) as cell ("shiftId" uuid, "dayOffset" smallint)
        where cell."shiftId" = staffing.shift_id and cell."dayOffset" = staffing.day_offset
      );

    delete from public.schedule_employees as roster
    where roster.schedule_id = v_schedule_id
      and not exists (
        select 1
        from jsonb_array_elements_text(p_employee_ids) as person (employee_id)
        where person.employee_id::uuid = roster.employee_id
      );
  end if;

  -- A cell that already exists keeps its row, and with it its assignments; only its required count is set. This is the
  -- update that the column grant of S-04 allows.
  insert into public.schedule_staffing (schedule_id, shift_id, day_offset, required_count)
  select v_schedule_id, cell."shiftId", cell."dayOffset", cell."requiredCount"
  from jsonb_to_recordset(p_staffing) as cell ("shiftId" uuid, "dayOffset" smallint, "requiredCount" smallint)
  on conflict (schedule_id, shift_id, day_offset) do update set required_count = excluded.required_count;

  insert into public.schedule_employees (schedule_id, employee_id)
  select v_schedule_id, person.employee_id::uuid
  from jsonb_array_elements_text(p_employee_ids) as person (employee_id)
  on conflict (schedule_id, employee_id) do nothing;

  return v_schedule_id;
end;
$$;

-- non-obvious: PostgreSQL grants execute on a new function to PUBLIC, and Supabase default privileges also grant it to
-- anon, so both are revoked and only signed-in callers keep execute.
revoke execute on function public.save_schedule(uuid, date, text, jsonb, jsonb, text) from public, anon;
grant execute on function public.save_schedule(uuid, date, text, jsonb, jsonb, text) to authenticated;

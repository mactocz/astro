import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { listAbsencesOverlapping } from "@/lib/absences";
import { assertExactCount, logDatabaseError } from "@/lib/postgrest";
import {
  IMPACT_SCHEDULES_LIMIT,
  impactAbsenceWindow,
  impactScheduleWindow,
  type ImpactCell,
  type ImpactScheduleData,
} from "@/lib/services/vacation-impact";
import type { Absence, ScheduleStatus } from "@/types";

// The reads of the preview of a leave request (S-15): the schedules of its window in which the person has shifts, who
// else is on those shifts, and the absences that can fall on them. Everything is read on the session of the planner, so
// row-level security decides what is visible, and no rule is counted here (`findVacationImpact` does). It starts with the
// assignments of the person, so only the schedules that matter are read in full. A failed or incomplete read throws: the
// page then says that the impact could not be checked, and never shows a part of it as the whole.

// The two embeds are there to filter by the start date of the schedule, which an assignment holds through its cell.
const ASSIGNED_SELECT = "schedule_id, shift_id, day_offset, schedule_staffing!inner(schedules!inner(start_date))";
const SUMMARY_SELECT = "id, start_date, label, status, version, superseded";
// The snapshot of the shifts hangs on the schedule itself, and the assignments on their cell.
const SCHEDULE_SELECT =
  "id, schedule_staffing(shift_id, day_offset, required_count, shifts(name, start_minute, end_minute), schedule_assignments(employee_id)), schedule_approval_shifts(shift_id, name, start_minute, end_minute)";

interface AssignedRow {
  schedule_id: string;
  shift_id: string;
  day_offset: number;
}

interface SummaryRow {
  id: string;
  start_date: string;
  label: string | null;
  status: ScheduleStatus;
  version: number;
  superseded: boolean;
}

interface HoursRow {
  name: string;
  start_minute: number;
  end_minute: number;
}

interface ScheduleRow {
  id: string;
  schedule_staffing: {
    shift_id: string;
    day_offset: number;
    required_count: number;
    shifts: HoursRow | null;
    schedule_assignments: { employee_id: string }[];
  }[];
  schedule_approval_shifts: (HoursRow & { shift_id: string })[];
}

/** What `findVacationImpact` judges, and whether schedules were left out of it. */
export interface VacationImpactData {
  schedules: ImpactScheduleData[];
  /** Everybody's absences around the days of the request, of every status; empty when there is no schedule to judge. */
  absences: Absence[];
  /** True when more than `IMPACT_SCHEDULES_LIMIT` schedules have shifts of the person: the later ones are left out. */
  truncated: boolean;
}

function readFailure(scope: string, error: PostgrestError): Error {
  logDatabaseError(scope, "impact", error);
  return new Error(`Reading ${scope} failed (impact).`);
}

function incomplete(): Error {
  return new Error("Reading schedules failed (impact): a schedule or an assignment is missing from the answer.");
}

// The cells of the person in a schedule, by their assignments read first. Each must be in the answer about the schedule
// with the person on it.
function toCells(row: ScheduleRow, assigned: readonly AssignedRow[], employeeId: string): ImpactCell[] {
  return assigned.map(({ shift_id, day_offset }) => {
    const cell = row.schedule_staffing.find((entry) => entry.shift_id === shift_id && entry.day_offset === day_offset);
    const employeeIds = cell?.schedule_assignments.map((assignment) => assignment.employee_id) ?? [];
    if (!cell?.shifts || !employeeIds.includes(employeeId)) {
      throw incomplete();
    }
    return {
      shiftId: shift_id,
      dayOffset: day_offset,
      requiredCount: cell.required_count,
      employeeIds,
      shift: { name: cell.shifts.name, startMinute: cell.shifts.start_minute, endMinute: cell.shifts.end_minute },
    };
  });
}

/**
 * The data of the preview of a request: the schedules that start in its window (`impactScheduleWindow`), have an
 * assignment of the person and are not superseded, by start date and then id, at most `IMPACT_SCHEDULES_LIMIT` of them,
 * with the cells of the person only; and the absences of `impactAbsenceWindow`. Without such a schedule nothing further is
 * read. Throws when a read fails, when an answer is cut off and when a schedule or an assignment found before is missing.
 */
export async function readVacationImpactData(
  supabase: SupabaseClient,
  request: Pick<Absence, "employeeId" | "startDate" | "endDate">,
): Promise<VacationImpactData> {
  const nothing: VacationImpactData = { schedules: [], absences: [], truncated: false };
  const starts = impactScheduleWindow(request);
  const own = await supabase
    .from("schedule_assignments")
    .select(ASSIGNED_SELECT, { count: "exact" })
    .eq("employee_id", request.employeeId)
    .gte("schedule_staffing.schedules.start_date", starts.from)
    .lte("schedule_staffing.schedules.start_date", starts.to);
  if (own.error) {
    throw readFailure("schedule_assignments", own.error);
  }
  const ownRows = own.data as unknown as AssignedRow[];
  assertExactCount("schedule_assignments", ownRows.length, own.count, "impact");
  if (ownRows.length === 0) {
    return nothing;
  }
  const assigned = new Map<string, AssignedRow[]>();
  for (const row of ownRows) {
    assigned.set(row.schedule_id, [...(assigned.get(row.schedule_id) ?? []), row]);
  }

  // One row more than the limit tells whether there is anything beyond it.
  const list = await supabase
    .from("schedule_summaries")
    .select(SUMMARY_SELECT)
    .in("id", [...assigned.keys()])
    .eq("superseded", false)
    .order("start_date")
    .order("id")
    .limit(IMPACT_SCHEDULES_LIMIT + 1);
  if (list.error) {
    throw readFailure("schedule_summaries", list.error);
  }
  const found = list.data as unknown as SummaryRow[];
  const kept = found.slice(0, IMPACT_SCHEDULES_LIMIT);
  if (kept.length === 0) {
    return nothing;
  }

  const keptIds = kept.map(({ id }) => id);
  const detail = await supabase.from("schedules").select(SCHEDULE_SELECT).in("id", keptIds);
  if (detail.error) {
    throw readFailure("schedules", detail.error);
  }
  const rows = new Map((detail.data as unknown as ScheduleRow[]).map((row) => [row.id, row]));
  const schedules = kept.map((summary): ImpactScheduleData => {
    const row = rows.get(summary.id);
    if (row === undefined) {
      throw incomplete();
    }
    return {
      id: summary.id,
      startDate: summary.start_date,
      label: summary.label,
      status: summary.status,
      version: summary.version,
      superseded: summary.superseded,
      cells: toCells(row, assigned.get(summary.id) ?? [], request.employeeId),
      approvedShifts: row.schedule_approval_shifts.map((shift) => ({
        shiftId: shift.shift_id,
        name: shift.name,
        startMinute: shift.start_minute,
        endMinute: shift.end_minute,
      })),
    };
  });

  const days = impactAbsenceWindow(request);
  const absences = await listAbsencesOverlapping(supabase, days.from, days.to);
  return { schedules, absences, truncated: found.length > IMPACT_SCHEDULES_LIMIT };
}

import { absenceInterval, isAbsenceConfirmed, rangesOverlap } from "@/lib/services/absence";
import { addDays, compareText, dayColumns, PERIOD_DAYS } from "@/lib/services/schedule";
import { endsNextDay, formatShiftTimes } from "@/lib/services/shift";
import { shiftInterval } from "@/lib/services/work-hours";
import type {
  Absence,
  ApprovalSnapshotShift,
  ScheduleStatus,
  VacationImpact,
  VacationImpactSchedule,
  VacationImpactShift,
} from "@/types";

// What a vacation would do to the schedules (S-15): the shifts of the person of a leave request that fall on its days, in
// drafts and in approved schedules, with the people who would be left on them. Pure functions; nothing here reads or
// writes anything, and no work-time rule is counted. "Today" is always handed in as `YYYY-MM-DD`: the day in
// Europe/Warsaw (`warsawDate`). The overlap is counted as the rule `absence` counts it: the minutes a shift takes against
// the whole days of an absence.

/** The most schedules the preview of one request reads; later ones are left out and the page says so. */
export const IMPACT_SCHEDULES_LIMIT = 30;

/** A staffing cell the person of the request is assigned to, as the database holds it now. */
export interface ImpactCell {
  shiftId: string;
  /** Days after the start date, 0 to 6. */
  dayOffset: number;
  requiredCount: number;
  /** Everybody assigned to the cell, the person of the request included. */
  employeeIds: readonly string[];
  /** The shift as the dictionary has it now. */
  shift: { name: string; startMinute: number; endMinute: number };
}

/** A schedule of the window of a request that has the person of the request in some of its cells. */
export interface ImpactScheduleData {
  id: string;
  /** The first day as `YYYY-MM-DD`. */
  startDate: string;
  label: string | null;
  status: ScheduleStatus;
  version: number;
  /** True for an approved version that a later approved one has replaced. */
  superseded: boolean;
  cells: readonly ImpactCell[];
  /** The shifts as they were approved; empty for a draft. */
  approvedShifts: readonly ApprovalSnapshotShift[];
}

type ImpactRequest = Pick<Absence, "employeeId" | "startDate" | "endDate">;
type OtherAbsence = Pick<Absence, "employeeId" | "status" | "startDate" | "endDate">;

/**
 * The first and the last start date (both included) of a schedule that can hold a shift on the days of the request: the
 * seventh day after the start is the one a night shift of the last day runs into. Throws a RangeError for a date that
 * `parseIsoDate` rejects; `from` itself may lie before 2020, so it is only to be compared with.
 */
export function impactScheduleWindow({ startDate, endDate }: Pick<ImpactRequest, "startDate" | "endDate">): {
  from: string;
  to: string;
} {
  return { from: addDays(startDate, -PERIOD_DAYS), to: endDate };
}

/**
 * The days (both included) whose absences can meet a shift that meets the request: such a shift begins the day before it
 * at the earliest and ends the day after it at the latest. Throws a RangeError for a date that `parseIsoDate` rejects;
 * the days of the result may lie outside 2020 to 2099, so they are only to be compared with.
 */
export function impactAbsenceWindow({ startDate, endDate }: Pick<ImpactRequest, "startDate" | "endDate">): {
  from: string;
  to: string;
} {
  return { from: addDays(startDate, -1), to: addDays(endDate, 1) };
}

// A span of minutes, from midnight of the first day of whatever it is counted from.
type Span = ReturnType<typeof absenceInterval>;

// The approved absences of every person as spans counted from `base`. Made once for all the schedules, so that the dates
// of an absence are parsed once, and a shift looks at the people of its own cell only: the page of a long request would
// otherwise pay for every pair of a shift and an absence of anybody.
function approvedSpans(base: string, absences: readonly OtherAbsence[]): Map<string, Span[]> {
  const byEmployee = new Map<string, Span[]>();
  for (const absence of absences) {
    if (!isAbsenceConfirmed(absence.status)) {
      continue;
    }
    const span = absenceInterval(base, absence);
    const spans = byEmployee.get(absence.employeeId);
    if (spans === undefined) {
      byEmployee.set(absence.employeeId, [span]);
    } else {
      spans.push(span);
    }
  }
  return byEmployee;
}

// The shifts of the person in `schedule` that share a moment with the days of the request, by day, start and shift id.
// `approved` holds the spans of the approved absences, counted from the first day of the request.
function collidingShifts(
  schedule: ImpactScheduleData,
  request: ImpactRequest,
  approved: ReadonlyMap<string, readonly Span[]>,
): VacationImpactShift[] {
  const { startDate } = schedule;
  // What turns a time of this schedule into one counted from the first day of the request.
  const shiftToBase = absenceInterval(request.startDate, { startDate, endDate: startDate }).start;
  const snapshot = new Map(schedule.approvedShifts.map((shift) => [shift.shiftId, shift]));
  const days = dayColumns(startDate);
  const vacation = absenceInterval(startDate, request);
  const found: { startMinute: number; entry: VacationImpactShift }[] = [];
  for (const cell of schedule.cells) {
    // An approved schedule keeps the names and hours it was approved with, a draft follows the dictionary.
    const shift = schedule.status === "approved" ? snapshot.get(cell.shiftId) : cell.shift;
    if (shift === undefined || !cell.employeeIds.includes(request.employeeId)) {
      continue;
    }
    const span = shiftInterval(shift, cell.dayOffset);
    if (!rangesOverlap(span, vacation)) {
      continue;
    }
    const others = [...new Set(cell.employeeIds)].filter((id) => id !== request.employeeId);
    const fromBase = { start: span.start + shiftToBase, end: span.end + shiftToBase };
    const away = others.filter((id) => approved.get(id)?.some((absent) => rangesOverlap(fromBase, absent)));
    const { date, label } = days[cell.dayOffset];
    found.push({
      startMinute: shift.startMinute,
      entry: {
        shiftId: cell.shiftId,
        dayOffset: cell.dayOffset,
        date,
        dayLabel: label,
        name: shift.name,
        times: formatShiftTimes(shift),
        endsNextDay: endsNextDay(shift),
        requiredCount: cell.requiredCount,
        remainingCount: others.length - away.length,
        absentOthersCount: away.length,
      },
    });
  }
  return found
    .sort(
      (a, b) =>
        a.entry.dayOffset - b.entry.dayOffset ||
        a.startMinute - b.startMinute ||
        compareText(a.entry.shiftId, b.entry.shiftId),
    )
    .map(({ entry }) => entry);
}

/**
 * The schedules with a shift of the person of the request on its days, by start date and then id, each with those shifts.
 * A shift counts when it shares a moment with the whole days of the request: a night shift that runs into the first day
 * does, one that ends at midnight as that day starts does not. A superseded version is left out, while the approved
 * version and the draft of the next one both count. An approved schedule goes by the hours it was approved with, and a
 * shift it has no copy of is left out. `remainingCount` is the cell without the person and without those whose approved
 * absence, of any kind, meets the shift; `absences` may hold anybody's, of any status, so a request that waits takes
 * nobody away. Days gone by count like any other. The result does not depend on the order of the input, which is only
 * read. Throws a RangeError for a date that `parseIsoDate` rejects.
 */
export function findVacationImpact(
  request: ImpactRequest,
  schedules: readonly ImpactScheduleData[],
  absences: readonly OtherAbsence[],
): VacationImpact {
  const approved = approvedSpans(request.startDate, absences);
  const found: VacationImpactSchedule[] = schedules
    .filter(({ superseded }) => !superseded)
    .map((schedule) => ({
      id: schedule.id,
      startDate: schedule.startDate,
      label: schedule.label,
      status: schedule.status,
      version: schedule.version,
      shifts: collidingShifts(schedule, request, approved),
    }))
    .filter(({ shifts }) => shifts.length > 0)
    .sort((a, b) => compareText(a.startDate, b.startDate) || compareText(a.id, b.id));
  const pairs = new Set(found.flatMap(({ shifts }) => shifts.map(({ date, shiftId }) => `${date}|${shiftId}`)));
  return { schedules: found, collisionCount: pairs.size };
}

/**
 * Who is left on a shift: "po zdjęciu tej osoby: 1 z 2, brakuje 1", "…, komplet" or "…, nadmiar 1", and then
 * "(nieobecne także: N)" when others were left out for an absence of their own.
 */
export function formatImpactStaffing({
  requiredCount,
  remainingCount,
  absentOthersCount,
}: Pick<VacationImpactShift, "requiredCount" | "remainingCount" | "absentOthersCount">): string {
  const short = requiredCount - remainingCount;
  const state = short > 0 ? `brakuje ${short}` : short < 0 ? `nadmiar ${-short}` : "komplet";
  const others = absentOthersCount > 0 ? ` (nieobecne także: ${absentOthersCount})` : "";
  return `po zdjęciu tej osoby: ${remainingCount} z ${requiredCount}, ${state}${others}`;
}

/** What to say about a request whose days are over on `today`, in whole or in part; null while none of them is. */
export function vacationTermNote(
  { startDate, endDate }: Pick<ImpactRequest, "startDate" | "endDate">,
  today: string,
): string | null {
  // A date as YYYY-MM-DD orders the same as text and as time.
  if (compareText(endDate, today) < 0) {
    return "Dni tego wniosku już minęły.";
  }
  return compareText(startDate, today) < 0 ? "Część dni tego wniosku już minęła." : null;
}

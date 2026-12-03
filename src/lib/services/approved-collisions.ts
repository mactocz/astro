import { absenceInterval, isAbsenceConfirmed, rangesOverlap } from "@/lib/services/absence";
import { absenceViolations } from "@/lib/services/rules";
import { addDays, compareText, PERIOD_DAYS, periodEnd } from "@/lib/services/schedule";
import { endsNextDay } from "@/lib/services/shift";
import { shiftInterval } from "@/lib/services/work-hours";
import type {
  Absence,
  AbsenceOption,
  ApprovalSnapshotEmployee,
  ApprovalSnapshotShift,
  AssignmentInput,
  ScheduleSummary,
} from "@/types";

// The approved absences that fall on a shift of an approved schedule (S-13). The record of an approval shows what the
// schedule was approved with, so an absence entered afterwards is no part of it: the planner's list of absences marks such
// an entry, the page of the schedule lists the shifts apart from the record (S-15, `describeScheduleCollisions`), and the
// planner can then make a new version. Pure functions; nothing here reads or writes anything. "Today" is always handed in
// as `YYYY-MM-DD`: the day in Europe/Warsaw (`warsawDate`). The overlap is counted as the rule `absence` counts it: the
// minutes a shift takes against the whole days of an absence.

/** The most schedules that are read to look for collisions: each takes two requests, and a request of the Worker has 50. */
export const COLLISION_SCHEDULES_LIMIT = 15;

/** An approved schedule with who works when in it, and the hours of its shifts as they were approved. */
export interface ApprovedScheduleShifts {
  scheduleId: string;
  /** The first day as `YYYY-MM-DD`. */
  startDate: string;
  assignments: readonly AssignmentInput[];
  shifts: readonly Pick<ApprovalSnapshotShift, "shiftId" | "startMinute" | "endMinute">[];
}

/** An approved schedule that has a shift of the person on a day of their absence. */
export interface ApprovedCollision {
  scheduleId: string;
  startDate: string;
}

// True when the absence has at least one of the days `from` to `to`. No shift of a schedule can meet an absence that has
// none of its first day to the seventh after it (the seven days, and the one a night shift of the last day runs into).
function hasDayIn(absence: Pick<Absence, "startDate" | "endDate">, from: string, to: string): boolean {
  return compareText(absence.startDate, to) <= 0 && compareText(from, absence.endDate) <= 0;
}

/**
 * The schedules of the list (`listSchedules`) that have to be read to find the collisions of `absences`: the approved ones
 * that no newer version supersedes, that start at most seven days before `today` (an earlier one is over) and whose days,
 * from the first to the seventh after it, meet an approved absence. By start date, then id. Without an approved absence
 * there is nothing to read. Otherwise not checked when there are more than `COLLISION_SCHEDULES_LIMIT` of them, or when
 * the list was cut off and even its oldest schedule starts that recently, so one that matters may be missing. The result
 * does not depend on the order of the input, which is only read.
 */
export function selectCollisionCandidates<
  S extends Pick<ScheduleSummary, "id" | "startDate" | "status" | "superseded">,
>(
  { schedules, truncated }: { schedules: readonly S[]; truncated: boolean },
  absences: readonly Pick<Absence, "status" | "startDate" | "endDate">[],
  today: string,
): { checked: true; candidates: S[] } | { checked: false } {
  const earliestStart = addDays(today, -PERIOD_DAYS);
  const approved = absences.filter(({ status }) => isAbsenceConfirmed(status));
  // Without an approved absence nothing can collide, whatever the list holds or leaves out.
  if (approved.length === 0) {
    return { checked: true, candidates: [] };
  }
  if (truncated && schedules.every(({ startDate }) => compareText(startDate, earliestStart) >= 0)) {
    return { checked: false };
  }
  const candidates = schedules
    .filter(({ status, superseded, startDate }) => {
      if (status !== "approved" || superseded || compareText(startDate, earliestStart) < 0) {
        return false;
      }
      const seventhDay = addDays(startDate, PERIOD_DAYS);
      return approved.some((absence) => hasDayIn(absence, startDate, seventhDay));
    })
    .sort((a, b) => compareText(a.startDate, b.startDate) || compareText(a.id, b.id));
  return candidates.length > COLLISION_SCHEDULES_LIMIT ? { checked: false } : { checked: true, candidates };
}

// For each person of a schedule, the minutes their shifts take on its timeline and the last day it goes on for them. An
// assignment to a shift the approval has no copy of has no hours and is left out.
function shiftsByEmployee({ startDate, assignments, shifts }: ApprovedScheduleShifts) {
  const hours = new Map(shifts.map((shift) => [shift.shiftId, shift]));
  const sixthDayAfter = periodEnd(startDate);
  const seventhDayAfter = addDays(startDate, PERIOD_DAYS);
  const people = new Map<string, { lastDay: string; spans: { start: number; end: number }[] }>();
  for (const { shiftId, dayOffset, employeeId } of assignments) {
    const shift = hours.get(shiftId);
    if (shift === undefined) {
      continue;
    }
    const person = people.get(employeeId) ?? { lastDay: sixthDayAfter, spans: [] };
    people.set(employeeId, person);
    person.spans.push(shiftInterval(shift, dayOffset));
    // A night shift on the last day keeps the schedule going into the next one.
    if (dayOffset === PERIOD_DAYS - 1 && endsNextDay(shift)) {
      person.lastDay = seventhDayAfter;
    }
  }
  return people;
}

/**
 * For each approved absence (whoever entered it) that meets a shift of its person in some of `schedules`, those schedules,
 * by start date and then id, under the id of the absence. An absence meets a shift when the two share a moment, both
 * counted on the timeline of the schedule: a night shift that runs into the first day of the absence does, one that ends at
 * midnight as the absence starts does not. A schedule counts while it goes on for that person: its last day (the sixth
 * after the start, or the seventh when they have a night shift on the last day) is not before `today`. An absence without
 * a collision has no entry. The keys come in code-unit order, the result does not depend on the order of the input, and
 * the input is only read. Throws a RangeError for a date that `parseIsoDate` rejects.
 */
export function findApprovedCollisions(
  absences: readonly Pick<Absence, "id" | "employeeId" | "status" | "startDate" | "endDate">[],
  schedules: readonly ApprovedScheduleShifts[],
  today: string,
): Record<string, ApprovedCollision[]> {
  const approved = absences.filter(({ status }) => isAbsenceConfirmed(status));
  const found = new Map<string, ApprovedCollision[]>();
  const ordered = [...schedules].sort(
    (a, b) => compareText(a.startDate, b.startDate) || compareText(a.scheduleId, b.scheduleId),
  );
  for (const schedule of ordered) {
    const { scheduleId, startDate } = schedule;
    const people = shiftsByEmployee(schedule);
    const seventhDayAfter = addDays(startDate, PERIOD_DAYS);
    for (const absence of approved) {
      const person = people.get(absence.employeeId);
      if (
        person === undefined ||
        compareText(person.lastDay, today) < 0 ||
        // Told apart by the dates first, which costs far less than counting the minutes of every absence of the list.
        !hasDayIn(absence, startDate, seventhDayAfter)
      ) {
        continue;
      }
      const days = absenceInterval(startDate, absence);
      if (person.spans.some((span) => rangesOverlap(span, days))) {
        found.set(absence.id, [...(found.get(absence.id) ?? []), { scheduleId, startDate }]);
      }
    }
  }
  return Object.fromEntries([...found].sort(([a], [b]) => compareText(a, b)));
}

/** What the collisions that the page of one approved schedule lists are counted from. */
export interface ScheduleCollisionInput {
  /** The first day as `YYYY-MM-DD`. */
  startDate: string;
  assignments: readonly AssignmentInput[];
  /** The shifts as they were approved. */
  shifts: readonly ApprovalSnapshotShift[];
  /** The people as they were approved. */
  employees: readonly Pick<ApprovalSnapshotEmployee, "employeeId" | "displayName" | "fte">[];
  absences: readonly AbsenceOption[];
}

/**
 * For the page of one approved schedule: the shifts of it that fall on an approved absence of their person, of any kind and
 * whoever entered it, each as the text the rule `absence` gives for it in a draft, in the order of the rules
 * (`absenceViolations`), with the names and hours of the approval. A requested or a rejected absence gives nothing, no
 * other rule is counted, and days that are over count like any other. The input is only read. Throws a RangeError for a
 * date that `parseIsoDate` rejects.
 */
export function describeScheduleCollisions({
  startDate,
  assignments,
  shifts,
  employees,
  absences,
}: ScheduleCollisionInput): string[] {
  return absenceViolations({
    startDate,
    // The rule reads neither the staffing nor the FTE of a person.
    staffing: [],
    assignments,
    shifts: shifts.map(({ shiftId, name, startMinute, endMinute }) => ({ id: shiftId, name, startMinute, endMinute })),
    employees: employees.map(({ employeeId, displayName, fte }) => ({ id: employeeId, name: displayName, fte })),
    // The approved ones only: the rule would warn about a requested one as well.
    absences: absences.filter(({ status }) => isAbsenceConfirmed(status)),
  }).map(({ reason }) => reason);
}

import {
  absenceInterval,
  absenceTypeLabel,
  compareStrength,
  isAbsenceConfirmed,
  lowerFirst,
  rangesOverlap,
} from "@/lib/services/absence";
import { addDays, compareText, dayColumns, PERIOD_DAYS, periodEnd } from "@/lib/services/schedule";
import { endsNextDay, formatShiftTimes, shiftDurationMinutes } from "@/lib/services/shift";
import { shiftInterval } from "@/lib/services/work-hours";
import type { Absence, AbsenceType, MyScheduleRow, MyScheduleShift, MyScheduleWeek } from "@/types";

// What an employee sees of their approved schedules (S-11): the flat rows of `my_schedule` put together into weeks, and
// which of those weeks each view of the page lists. The function gives the current version of each schedule only (S-12),
// so a week is never put together from two versions. A shift that falls on an approved absence of the employee says so
// (S-15), counted as the rule `absence` counts it: the minutes the shift takes against the whole days of the absence.
// Pure functions; nothing here reads or writes anything, and no result depends on the time zone of the machine: calendar
// days are counted in UTC, and the one place that needs a clock names Europe/Warsaw.

/** The two views of the page: the weeks still going on or ahead, and the ones that are over. */
export type MyScheduleView = "current" | "past";

/** What the weeks read of an absence of the employee: its days, its kind and whether it is approved. */
export type OwnScheduleAbsence = Pick<Absence, "type" | "status" | "startDate" | "endDate">;

/** How far back the past view goes: the weeks that start at most this many days before today. */
const PAST_DAYS = 365;

// How many days before today the rows are read from. That is further back than what a view shows, because a week is
// marked as overlapping also when the other schedule is not on the screen. A current week starts at most a week before
// today and a schedule that shares days with it less than a week before that; in the past view the same holds one week
// before the oldest week it lists.
const READ_BACK_DAYS: Record<MyScheduleView, number> = {
  current: 2 * PERIOD_DAYS,
  past: PAST_DAYS + PERIOD_DAYS,
};

const UNKNOWN_SHIFT_NAME = "(niedostępne)";

// Read part by part, so that the order and the separators of no locale end up in a result. `h23` writes midnight as 00.
const warsawFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Warsaw",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function warsawParts(instant: Date): Partial<Record<Intl.DateTimeFormatPartTypes, string>> {
  return Object.fromEntries(warsawFormat.formatToParts(instant).map(({ type, value }) => [type, value]));
}

/** The day it is in Poland at this point in time, as `YYYY-MM-DD`. */
export function warsawDate(instant: Date): string {
  const { year, month, day } = warsawParts(instant);
  return `${year}-${month}-${day}`;
}

/** The day and time of an approval in Poland, `dd.mm.rrrr, GG:MM`, from an ISO timestamp. */
export function formatApprovedAt(approvedAt: string): string {
  const { day, month, year, hour, minute } = warsawParts(new Date(approvedAt));
  return `${day}.${month}.${year}, ${hour}:${minute}`;
}

/** The earliest start date to read for a view, as `YYYY-MM-DD`; `today` is `YYYY-MM-DD` too. */
export function myScheduleSince(today: string, view: MyScheduleView): string {
  return addDays(today, -READ_BACK_DAYS[view]);
}

interface ShiftHours {
  name: string;
  startMinute: number;
  endMinute: number;
}

// The name and hours of a row, or null when it has none: the approval has no copy of the shift, or the row stands for a
// schedule without any shift of the employee.
function hoursOf({ shiftName, startMinute, endMinute }: MyScheduleRow): ShiftHours | null {
  return shiftName === null || startMinute === null || endMinute === null
    ? null
    : { name: shiftName, startMinute, endMinute };
}

// By start, end and name; a shift with no known hours goes after the others.
function compareHours(a: ShiftHours | null, b: ShiftHours | null): number {
  if (a === null || b === null) {
    return Number(a === null) - Number(b === null);
  }
  return a.startMinute - b.startMinute || a.endMinute - b.endMinute || compareText(a.name, b.name);
}

// One absence on the timeline of a week.
interface AbsenceSpan {
  type: AbsenceType;
  start: number;
  end: number;
}

// The absences with a day among the seven of the week or the one after them, which a night shift of the last day runs
// into, as spans on the timeline of the week, the strongest first. Told apart by the dates first, which costs far less
// than counting the minutes of every absence for every week of a year.
function spansOfWeek(startDate: string, absences: readonly OwnScheduleAbsence[]): AbsenceSpan[] {
  const dayAfter = addDays(startDate, PERIOD_DAYS);
  return absences
    .filter((absence) => compareText(absence.startDate, dayAfter) <= 0 && compareText(startDate, absence.endDate) <= 0)
    .sort(compareStrength)
    .map((absence) => ({ type: absence.type, ...absenceInterval(startDate, absence) }));
}

// The kind of the strongest absence that shares a moment with the shift, or null. A shift with no known hours meets none.
function absenceOn(hours: ShiftHours | null, dayOffset: number, spans: readonly AbsenceSpan[]): AbsenceType | null {
  if (hours === null) {
    return null;
  }
  const shift = shiftInterval(hours, dayOffset);
  return spans.find((span) => rangesOverlap(shift, span))?.type ?? null;
}

function toShift(hours: ShiftHours | null, absence: AbsenceType | null): MyScheduleShift {
  return hours === null
    ? { name: UNKNOWN_SHIFT_NAME, times: "", endsNextDay: false, absence }
    : { name: hours.name, times: formatShiftTimes(hours), endsNextDay: endsNextDay(hours), absence };
}

// For the start dates of the weeks, earliest first: which of them share a day with another one. Every period is seven days
// long, so a week that shares a day with any other shares one with a neighbour in this order, and only neighbours are
// compared. That matters: the past view reads a year of weeks, and comparing each with each costs more CPU than a request
// has. Only the seven days count: the morning after a night shift on the last day does not make a week overlap the next.
function overlapFlags(starts: readonly string[]): boolean[] {
  const sharesWithNext = starts.map(
    (start, index) => index + 1 < starts.length && starts[index + 1] <= periodEnd(start),
  );
  return starts.map((_start, index) => sharesWithNext[index] || (index > 0 && sharesWithNext[index - 1]));
}

// The week of one schedule, from its rows (at least one) and the approved absences of the employee, but for the overlap,
// which takes the other schedules.
function toWeek(
  rows: readonly MyScheduleRow[],
  absences: readonly OwnScheduleAbsence[],
): Omit<MyScheduleWeek, "overlaps"> {
  // The same in every row of a schedule.
  const [{ scheduleId, startDate, approvedAt, changed, onRoster }] = rows;
  const spans = spansOfWeek(startDate, absences);
  const days = dayColumns(startDate).map(({ offset, date, label }) => ({
    date,
    label,
    shifts: rows
      .filter((row) => row.dayOffset === offset)
      .map(hoursOf)
      .sort(compareHours)
      .map((hours) => toShift(hours, absenceOn(hours, offset, spans))),
  }));
  // A night shift on the last day keeps the week going into the next one. Counted from the start date, because the last
  // day of the latest accepted week is past the dates `addDays` takes.
  const lastDate = days[PERIOD_DAYS - 1].shifts.some((shift) => shift.endsNextDay)
    ? addDays(startDate, PERIOD_DAYS)
    : periodEnd(startDate);
  const totalMinutes = rows.reduce((sum, row) => {
    const hours = hoursOf(row);
    return hours === null ? sum : sum + shiftDurationMinutes(hours);
  }, 0);
  return { scheduleId, startDate, approvedAt, lastDate, changed, removed: !onRoster, totalMinutes, days };
}

/**
 * The weeks of the rows, one for each schedule, by start date and then id. Every schedule of the rows that still has the
 * employee on its roster counts for `overlaps`, so it must be given all that were read and not only those a view lists. A
 * removed week holds nothing of theirs, so it is neither marked nor a reason to mark another. `absences` are those of the
 * employee: a shift that shares a moment with an approved one (of any kind, whoever entered it) carries the kind of the
 * strongest such (`compareStrength`); a requested or a rejected one counts for nothing, and so does a shift with no known
 * hours. The absences change neither the days nor the sum. The result does not depend on the order of `rows` or of
 * `absences`, which are only read. Throws a RangeError for a date that `parseIsoDate` rejects.
 */
export function buildMyWeeks(
  rows: readonly MyScheduleRow[],
  absences: readonly OwnScheduleAbsence[] = [],
): MyScheduleWeek[] {
  const bySchedule = new Map<string, MyScheduleRow[]>();
  for (const row of rows) {
    const own = bySchedule.get(row.scheduleId);
    if (own) {
      own.push(row);
    } else {
      bySchedule.set(row.scheduleId, [row]);
    }
  }
  const approved = absences.filter(({ status }) => isAbsenceConfirmed(status));
  const weeks = Array.from(bySchedule.values(), (own) => toWeek(own, approved)).sort(
    (a, b) => compareText(a.startDate, b.startDate) || compareText(a.scheduleId, b.scheduleId),
  );
  const kept = weeks.filter(({ removed }) => !removed);
  const flags = overlapFlags(kept.map(({ startDate }) => startDate));
  const overlapping = new Set(kept.filter((_week, index) => flags[index]).map(({ scheduleId }) => scheduleId));
  return weeks.map((week) => ({ ...week, overlaps: overlapping.has(week.scheduleId) }));
}

/**
 * What stands under a shift that falls on an approved absence of the employee, e.g. "W tym czasie masz zatwierdzoną
 * nieobecność: urlop.": the kind in lower case (the "L4" of a sick leave stays), in words, so that no colour carries it.
 */
export function formatShiftAbsence(type: AbsenceType): string {
  return `W tym czasie masz zatwierdzoną nieobecność: ${lowerFirst(absenceTypeLabel(type))}.`;
}

/**
 * The weeks a view lists, as a new list. `current`: those whose last day is today or later, the earliest start first.
 * `past`: those whose last day is before today and that start at most 365 days before it, the latest start first. Of two
 * weeks with the same start the later approval comes first, then the id decides. `today` is `YYYY-MM-DD`.
 */
export function selectWeeks(weeks: readonly MyScheduleWeek[], today: string, view: MyScheduleView): MyScheduleWeek[] {
  const oldest = addDays(today, -PAST_DAYS);
  const direction = view === "current" ? 1 : -1;
  return weeks
    .filter((week) => (view === "current" ? week.lastDate >= today : week.lastDate < today && week.startDate >= oldest))
    .sort(
      (a, b) =>
        direction * compareText(a.startDate, b.startDate) ||
        // As points in time, not as text.
        new Date(b.approvedAt).getTime() - new Date(a.approvedAt).getTime() ||
        compareText(a.scheduleId, b.scheduleId),
    );
}

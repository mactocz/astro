import {
  ABSENCE_FIELD_ERRORS,
  absenceDayCount,
  absenceStatusLabel,
  absenceTypeLabel,
  formatAbsenceDays,
  formatAbsenceRange,
  isAbsenceJudged,
  isPendingVacationRequest,
  parseAbsenceDate,
  sortAbsences,
} from "@/lib/services/absence";
import { compareText } from "@/lib/services/schedule";
import type {
  Absence,
  AbsenceReporter,
  OwnAbsenceEntry,
  OwnAbsenceFieldErrors,
  OwnAbsenceInput,
  OwnAbsenceType,
} from "@/types";

// The absences an employee reports themselves (S-13) and the leave they ask for (S-14): the rules shared by the form and the
// API route. The database repeats what protects the data (the types and the status each one gets, the first day from today
// on, whose row it is, what may be removed), so these functions say it in words before a request gets that far. "Today" is
// always handed in as `YYYY-MM-DD`: the day in Europe/Warsaw (`warsawDate`), as the database takes it. Dates are compared
// as canonical `YYYY-MM-DD` text, so nothing here depends on a clock or a time zone.

/**
 * The types an employee may enter, in the order the form lists them. Leave is last and says that it is a request: unlike
 * the other two it waits for the decision of the planner.
 */
export const OWN_ABSENCE_TYPES: readonly { value: OwnAbsenceType; label: string }[] = [
  { value: "sick_leave", label: absenceTypeLabel("sick_leave") },
  { value: "other", label: absenceTypeLabel("other") },
  { value: "vacation", label: `${absenceTypeLabel("vacation")} (wniosek)` },
];

// One message per field, shown next to the form field and returned by the API. The date fields are worded as in the form of
// the planner, but for the first day before today, which only an employee is held to.
const FIELD_ERRORS = {
  type: "Wybierz rodzaj: zwolnienie lekarskie (L4), inną nieobecność albo urlop (wniosek).",
  startDate: ABSENCE_FIELD_ERRORS.startDate,
  startDateBeforeToday:
    "Data początku nie może być wcześniejsza niż dzisiaj. Wcześniejszą nieobecność wpisze planista.",
  endDate: ABSENCE_FIELD_ERRORS.endDate,
  endDateBeforeStart: ABSENCE_FIELD_ERRORS.endDateBeforeStart,
} as const;

/**
 * Validates and normalises a raw report or leave request with the keys `type` (`sick_leave`, `other` or `vacation`),
 * `startDate` and `endDate` (`RRRR-MM-DD`, 2020-01-01 to 2099-12-31, the end not before the start, both days included),
 * where the first day is not before `today`. Anything that is not an object counts as empty fields. Every invalid field is
 * reported at once, each with one message; an end before the start is only compared when both dates are well formed. Other
 * keys, such as an `employeeId`, a `status` or a `reportedBy`, are left out of the value instead of being passed through,
 * and the input is not changed.
 */
export function validateOwnAbsenceInput(
  raw: unknown,
  today: string,
): { ok: true; value: OwnAbsenceInput } | { ok: false; errors: OwnAbsenceFieldErrors } {
  const input = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const type = OWN_ABSENCE_TYPES.find((entry) => entry.value === input.type)?.value;
  const startDate = parseAbsenceDate(input.startDate);
  const endDate = parseAbsenceDate(input.endDate);
  const startsBeforeToday = startDate !== undefined && compareText(startDate, today) < 0;
  const endsBeforeStart = startDate !== undefined && endDate !== undefined && compareText(endDate, startDate) < 0;

  if (type === undefined || startDate === undefined || endDate === undefined || startsBeforeToday || endsBeforeStart) {
    const errors: OwnAbsenceFieldErrors = {};
    if (type === undefined) {
      errors.type = FIELD_ERRORS.type;
    }
    if (startDate === undefined) {
      errors.startDate = FIELD_ERRORS.startDate;
    } else if (startsBeforeToday) {
      errors.startDate = FIELD_ERRORS.startDateBeforeToday;
    }
    if (endDate === undefined) {
      errors.endDate = FIELD_ERRORS.endDate;
    } else if (endsBeforeStart) {
      errors.endDate = FIELD_ERRORS.endDateBeforeStart;
    }
    return { ok: false, errors };
  }
  return { ok: true, value: { type, startDate, endDate } };
}

/**
 * True when an employee may remove their absence: they entered it themselves (the planner has not entered or corrected it),
 * it does not start before `today` and, for a vacation, it is still a request: a leave that was decided stays.
 */
export function canRemoveOwnAbsence(
  { reportedBy, startDate, type, status }: Pick<Absence, "reportedBy" | "startDate" | "type" | "status">,
  today: string,
): boolean {
  return (
    reportedBy === "employee" &&
    compareText(startDate, today) >= 0 &&
    (type !== "vacation" || isPendingVacationRequest({ type, status }))
  );
}

/**
 * The absences of one person that share at least one day with `range` (both ends of both included), of every type and
 * whoever entered them, except a rejected one, which counts for nothing. A new list in the order of `sortAbsences`, so the
 * result does not depend on the order of `absences`, which is only read.
 */
export function overlappingOwnAbsences<T extends Pick<Absence, "id" | "status" | "startDate" | "endDate">>(
  absences: readonly T[],
  range: Pick<Absence, "startDate" | "endDate">,
): T[] {
  return sortAbsences(
    absences.filter(
      (absence) =>
        isAbsenceJudged(absence.status) &&
        compareText(absence.startDate, range.endDate) <= 0 &&
        compareText(range.startDate, absence.endDate) <= 0,
    ),
  );
}

const SOURCE_LABELS: Record<AbsenceReporter, string> = {
  employee: "Zgłoszona przez Ciebie",
  planner: "Wpisana przez planistę",
};

/** Who entered an absence, as its owner is told: "Zgłoszona przez Ciebie" or "Wpisana przez planistę". */
export function ownAbsenceSourceLabel(reportedBy: AbsenceReporter): string {
  return SOURCE_LABELS[reportedBy];
}

/**
 * What the owner reads about an absence: the type, the days with their number ("24.11–26.11.2026 (3 dni)"), the status as
 * words and who entered it. Throws a RangeError for a date that `parseIsoDate` rejects.
 */
export function describeOwnAbsence(absence: OwnAbsenceEntry): {
  type: string;
  days: string;
  status: string;
  source: string;
} {
  return {
    type: absenceTypeLabel(absence.type),
    days: `${formatAbsenceRange(absence)} (${formatAbsenceDays(absenceDayCount(absence))})`,
    status: absenceStatusLabel(absence.status),
    source: ownAbsenceSourceLabel(absence.reportedBy),
  };
}

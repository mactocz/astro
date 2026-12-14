// Test-only fixtures for the tests of the routes that act on what the assignment page shows (the approval, the proposal of
// the generator): the rows of one draft, what its page sends and the ways its reads go wrong. Not imported from
// application code.
import { approvalBasis } from "@/lib/services/approval";
import type { ReadFault } from "@/lib/testing/fake-supabase";
import type { AbsenceOption, AssignmentInput, Fte, StaffingCell } from "@/types";

// How the log says why a read failed, after the name of the read.
const CAUSES: Record<ReadFault, string> = {
  error: String.raw`\.$`,
  cut: String.raw`: the answer has \d+ of \d+ rows\.$`,
  no_count: ": the database gave no exact count",
};

/**
 * The end of the line a route logs about a read that failed, from "Reading" on, as the source of a regular expression.
 * `scope` is what the data module calls the thing it reads.
 */
export const failedRead = (scope: string, fault: ReadFault): string =>
  String.raw`Reading ${scope} failed \(\w+\)${CAUSES[fault]}`;

// The reads of a draft that ask for an exact count: the table and what the log calls it.
const COUNTED_READS = [
  ["shifts", "shifts"],
  ["employees", "employees"],
  ["schedule_assignments", "assignments"],
  ["absences", "absences"],
] as const;

/**
 * Every way a read of a draft goes wrong that a route acting on the assignment page can tell: the table the fault is put
 * on and the end of the line the route logs then.
 */
export const BROKEN_DRAFT_READS: readonly { table: string; fault: ReadFault; cause: string }[] = [
  // The read of the schedule asks for no count (an open gap, H3), so only its failure can be told apart.
  { table: "schedules", fault: "error", cause: failedRead("schedules", "error") },
  ...COUNTED_READS.flatMap(([table, scope]) =>
    (["error", "cut", "no_count"] as const).map((fault) => ({ table, fault, cause: failedRead(scope, fault) })),
  ),
];

/** Monday 02.11.2026. Its seven days hold no holiday, so the norm of a full-time week is 40 h. */
export const WEEK_START = "2026-11-02";
export const SCHEDULE_ID = "10000000-0000-4000-8000-000000000001";
/** The two people of the roster; whatever a scenario says about an FTE or an absence, it says about Anna. */
export const ANNA = "20000000-0000-4000-8000-000000000001";
export const PIOTR = "20000000-0000-4000-8000-000000000002";

const CREATED_AT = "2026-10-01T08:00:00+00:00";
const FULL_TIME: Fte = { numerator: 1, denominator: 1 };

/** One shift of one person on one day (0 is Monday), given by the clock times it starts and ends at ("06:00"). */
export interface Work {
  day: number;
  start: string;
  end: string;
  /** Anna without it. */
  employeeId?: string;
}

export interface Scenario {
  work: readonly Work[];
  /** The people every staffing cell needs; without it a cell needs exactly those who are put on it. */
  required?: number;
  /** Anna's FTE; full time without it. */
  fte?: Fte;
  /** Anna's absences. */
  absences?: readonly Omit<AbsenceOption, "employeeId">[];
}

const uuid = (group: number, index: number): string =>
  `${group}0000000-0000-4000-8000-${String(index).padStart(12, "0")}`;

const minuteOf = (time: string): number => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

/**
 * The tables a route reads for a draft of this scenario, in the column names of the database, and `shown`, what the
 * assignment page of that draft sends: the fingerprint of its data (the real `approvalBasis`) and the assignments on it.
 * One shift of the dictionary stands for each pair of times, and the staffing has a cell for each shift and day of `work`.
 */
export async function buildRouteFixture({ work, required, fte = FULL_TIME, absences = [] }: Scenario) {
  const people = [
    { id: ANNA, firstName: "Anna", lastName: "Nowak", fte },
    { id: PIOTR, firstName: "Piotr", lastName: "Zielony", fte: FULL_TIME },
  ];

  const shifts = new Map<string, { id: string; name: string; startMinute: number; endMinute: number }>();
  const cells = new Map<string, StaffingCell>();
  const assignments = work.map(({ day, start, end, employeeId = ANNA }): AssignmentInput => {
    const name = `${start}-${end}`;
    const shift = shifts.get(name) ?? {
      id: uuid(3, shifts.size + 1),
      name,
      startMinute: minuteOf(start),
      endMinute: minuteOf(end),
    };
    shifts.set(name, shift);
    const cell = cells.get(`${shift.id}/${day}`) ?? { shiftId: shift.id, dayOffset: day, requiredCount: 0 };
    cells.set(`${shift.id}/${day}`, { ...cell, requiredCount: required ?? cell.requiredCount + 1 });
    return { shiftId: shift.id, dayOffset: day, employeeId };
  });

  const schedule = { startDate: WEEK_START, staffing: [...cells.values()], employeeIds: [ANNA, PIOTR] };
  const ownAbsences = absences.map((absence): AbsenceOption => ({ employeeId: ANNA, ...absence }));
  const basis = await approvalBasis({
    schedule,
    shifts: [...shifts.values()],
    employees: people.map(({ id, firstName, lastName, fte }) => ({ id, name: `${lastName} ${firstName}`, fte })),
    absences: ownAbsences,
  });

  const tables = {
    schedules: [
      {
        id: SCHEDULE_ID,
        start_date: schedule.startDate,
        label: null,
        created_at: CREATED_AT,
        status: "draft",
        series_id: uuid(5, 1),
        version: 1,
        schedule_approvals: null,
        schedule_staffing: schedule.staffing.map(({ shiftId, dayOffset, requiredCount }) => ({
          shift_id: shiftId,
          day_offset: dayOffset,
          required_count: requiredCount,
        })),
        schedule_employees: schedule.employeeIds.map((employeeId) => ({ employee_id: employeeId })),
      },
    ],
    shifts: [...shifts.values()].map(({ id, name, startMinute, endMinute }) => ({
      id,
      name,
      start_minute: startMinute,
      end_minute: endMinute,
      created_at: CREATED_AT,
    })),
    employees: people.map(({ id, firstName, lastName, fte }) => ({
      id,
      first_name: firstName,
      last_name: lastName,
      email: null,
      fte_numerator: fte.numerator,
      fte_denominator: fte.denominator,
      created_at: CREATED_AT,
      user_id: null,
      invited_at: null,
      activated_at: null,
    })),
    schedule_assignments: assignments.map(({ shiftId, dayOffset, employeeId }) => ({
      shift_id: shiftId,
      day_offset: dayOffset,
      employee_id: employeeId,
      source: "manual",
    })),
    absences: ownAbsences.map(({ employeeId, type, status, startDate, endDate }, index) => ({
      id: uuid(4, index + 1),
      employee_id: employeeId,
      type,
      status,
      reported_by: status === "approved" ? "planner" : "employee",
      start_date: startDate,
      end_date: endDate,
      created_at: CREATED_AT,
    })),
  };

  return { tables, shown: { basis, assignments } };
}

import { createClient } from "@supabase/supabase-js";
import type { Role } from "@/types";
import type { DbActor } from "../database-declaration";
import { createAccount, type Account, type localSupabase, type ServiceClient } from "./database";

// The rows and accounts the behaviour of the database is asked about, made with the service-role key. They are there so
// that "nothing to see" never comes from an empty table, and a refusal never from anything but the role of the caller.
// Every row is named "Access-" (or hangs on one that is), and removeTestData removes them.

type Local = ReturnType<typeof localSupabase>;

export type SignedActor = Exclude<DbActor, "anonymous">;

const ROLES: Readonly<Record<SignedActor, Role | null>> = {
  no_role: null,
  employee: "employee",
  employee_unlinked: "employee",
  planner: "planner",
};

export interface Assigned {
  employeeId: string;
  day: number;
}

export interface ScheduleFixture {
  id: string;
  startDate: string;
  /** The days with a cell of the shift. */
  cells: readonly number[];
  roster: readonly string[];
  assigned: readonly Assigned[];
}

export interface Fixtures {
  runId: number;
  accounts: Readonly<Record<SignedActor, Account>>;
  /**
   * The employee rows: `employee`, `noRole` and `planner` are linked to the account of that actor, `other` to none. The
   * planner has one so that what only an employee gets is refused to them for their role, not for a missing row.
   */
  employees: Readonly<Record<"employee" | "other" | "noRole" | "planner", string>>;
  shift: { id: string; name: string; startMinute: number; endMinute: number };
  draft: ScheduleFixture;
  /** With a record of its approval and a snapshot. */
  approved: ScheduleFixture;
  absences: {
    employee: string;
    other: string;
    noRole: string;
    requestOfEmployee: string;
    requestOfOther: string;
  };
  /** A name of this run that no row has yet. */
  label: () => string;
  /** A day of 2091 that no absence of this run has yet; each is later than the one before. */
  day: () => string;
}

/** The rows a request with the service-role key gives; a failed one throws, so that it never passes for "nothing". */
export async function rowsOf(
  request: PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<unknown[]> {
  const { data, error } = await request;
  if (error) {
    throw new Error(`a request with the service-role key failed: ${error.message}`);
  }
  // No rows are asked back from most writes, and then there is no data.
  return (data ?? []) as unknown[];
}

async function insertedId(request: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<string> {
  const [row] = (await rowsOf(request)) as { id: string }[];
  return row.id;
}

export function addEmployee(
  db: ServiceClient,
  lastName: string,
  link: { user_id?: string; email?: string } = {},
): Promise<string> {
  const row = { first_name: "Access", last_name: lastName, fte_numerator: 1, fte_denominator: 1, ...link };
  return insertedId(db.from("employees").insert(row).select("id"));
}

export function addShift(db: ServiceClient, name: string): Promise<string> {
  return insertedId(db.from("shifts").insert({ name, start_minute: 360, end_minute: 840 }).select("id"));
}

export interface NewSchedule {
  label: string;
  shiftId: string;
  status?: "draft" | "approved";
  startDate?: string;
  cells?: readonly number[];
  roster: readonly string[];
  assigned?: readonly Assigned[];
}

export async function addSchedule(db: ServiceClient, schedule: NewSchedule): Promise<ScheduleFixture> {
  const { label, shiftId, status = "draft", startDate = "2090-01-02", cells = [0], roster, assigned = [] } = schedule;
  const id = await insertedId(db.from("schedules").insert({ start_date: startDate, label, status }).select("id"));
  // The cells and the roster come first: an assignment hangs on both.
  await rowsOf(
    db
      .from("schedule_staffing")
      .insert(cells.map((day) => ({ schedule_id: id, shift_id: shiftId, day_offset: day, required_count: 1 }))),
  );
  await rowsOf(
    db.from("schedule_employees").insert(roster.map((employeeId) => ({ schedule_id: id, employee_id: employeeId }))),
  );
  if (assigned.length > 0) {
    await rowsOf(
      db.from("schedule_assignments").insert(
        assigned.map(({ employeeId, day }) => ({
          schedule_id: id,
          shift_id: shiftId,
          day_offset: day,
          employee_id: employeeId,
        })),
      ),
    );
  }
  return { id, startDate, cells, roster, assigned };
}

export const approvalRow = (scheduleId: string, approver: Account) => ({
  schedule_id: scheduleId,
  approved_by: approver.id,
  approved_by_email: approver.email,
  violations: [],
  confirmed_keys: [],
  critical_count: 0,
  warning_count: 0,
});

export const shiftSnapshotRow = (scheduleId: string, shift: Fixtures["shift"]) => ({
  schedule_id: scheduleId,
  shift_id: shift.id,
  name: shift.name,
  start_minute: shift.startMinute,
  end_minute: shift.endMinute,
});

export const employeeSnapshotRow = (scheduleId: string, employeeId: string) => ({
  schedule_id: scheduleId,
  employee_id: employeeId,
  display_name: "Access",
  fte_numerator: 1,
  fte_denominator: 1,
  worked_minutes: 480,
  norm_minutes: 2400,
});

export interface NewAbsence {
  employeeId: string;
  startDate: string;
  endDate?: string;
  type?: "vacation" | "sick_leave" | "other";
  status?: "requested" | "approved";
  reportedBy?: "planner" | "employee";
}

export function addAbsence(db: ServiceClient, absence: NewAbsence): Promise<string> {
  const { employeeId, startDate, endDate = startDate, type = "other" } = absence;
  const { status = "approved", reportedBy = "planner" } = absence;
  const row = {
    employee_id: employeeId,
    type,
    status,
    start_date: startDate,
    end_date: endDate,
    reported_by: reportedBy,
  };
  return insertedId(db.from("absences").insert(row).select("id"));
}

export async function createFixtures(db: ServiceClient, runId: number): Promise<Fixtures> {
  let names = 0;
  const label = () => {
    names += 1;
    return `Access-${runId}-${names}`;
  };
  let days = 0;
  const day = () => {
    days += 1;
    return new Date(Date.UTC(2091, 0, days)).toISOString().slice(0, 10);
  };

  const account = (actor: SignedActor) => createAccount(db, `${runId}-db-${actor}`, ROLES[actor]);
  const accounts = {
    no_role: await account("no_role"),
    employee: await account("employee"),
    employee_unlinked: await account("employee_unlinked"),
    planner: await account("planner"),
  };

  const employees = {
    // With the address of the account, as an invitation leaves a row.
    employee: await addEmployee(db, label(), { user_id: accounts.employee.id, email: accounts.employee.email }),
    other: await addEmployee(db, label()),
    noRole: await addEmployee(db, label(), { user_id: accounts.no_role.id }),
    planner: await addEmployee(db, label(), { user_id: accounts.planner.id }),
  };

  const shiftName = label();
  const shift = { id: await addShift(db, shiftName), name: shiftName, startMinute: 360, endMinute: 840 };

  const draft = await addSchedule(db, {
    label: label(),
    shiftId: shift.id,
    roster: [employees.employee, employees.noRole],
    assigned: [
      { employeeId: employees.employee, day: 0 },
      { employeeId: employees.noRole, day: 0 },
    ],
  });
  // Everybody with a linked account works in it, so that my_schedule has something to keep from each of them.
  const approved = await addSchedule(db, {
    label: label(),
    shiftId: shift.id,
    status: "approved",
    startDate: "2090-02-06",
    cells: [0, 1],
    roster: [employees.employee, employees.noRole, employees.planner],
    assigned: [
      { employeeId: employees.employee, day: 0 },
      { employeeId: employees.noRole, day: 1 },
      { employeeId: employees.planner, day: 0 },
    ],
  });
  await rowsOf(db.from("schedule_approvals").insert(approvalRow(approved.id, accounts.planner)));
  await rowsOf(db.from("schedule_approval_shifts").insert(shiftSnapshotRow(approved.id, shift)));
  await rowsOf(
    db
      .from("schedule_approval_employees")
      .insert(approved.roster.map((employeeId) => employeeSnapshotRow(approved.id, employeeId))),
  );

  const entry = { startDate: "2090-05-01", endDate: "2090-05-02" };
  const request = {
    type: "vacation",
    status: "requested",
    reportedBy: "employee",
    startDate: "2090-06-01",
    endDate: "2090-06-05",
  } as const;
  const absences = {
    employee: await addAbsence(db, { ...entry, employeeId: employees.employee, type: "sick_leave" }),
    other: await addAbsence(db, { ...entry, employeeId: employees.other }),
    noRole: await addAbsence(db, { ...entry, employeeId: employees.noRole }),
    requestOfEmployee: await addAbsence(db, { ...request, employeeId: employees.employee }),
    requestOfOther: await addAbsence(db, { ...request, employeeId: employees.other }),
  };

  return { runId, accounts, employees, shift, draft, approved, absences, label, day };
}

/** A client of the API without a token. */
export function anonymousClient({ SUPABASE_URL, SUPABASE_KEY }: Local) {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** A client of the API as an actor holds it, with a token or without. */
export type ApiClient = ReturnType<typeof anonymousClient>;

/** A client that carries the token of the account, signed in against Auth directly. */
export async function signedInClient(local: Local, { email, password }: Account): Promise<ApiClient> {
  const client = anonymousClient(local);
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) {
    throw new Error(`signing in ${email}: ${error.message}`);
  }
  return client;
}

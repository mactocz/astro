import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import type { CallResult, DbActor, PLATFORM_FUNCTIONS, RELATIONS, RPC_FUNCTIONS } from "./database-declaration";
import type { ServiceClient } from "./support/database";
import {
  addAbsence,
  addEmployee,
  addSchedule,
  addShift,
  approvalRow,
  employeeSnapshotRow,
  rowsOf,
  shiftSnapshotRow,
  type ApiClient,
  type Fixtures,
  type NewAbsence,
  type NewSchedule,
  type ScheduleFixture,
} from "./support/fixtures";

// How each declared behaviour is asked about: which request an actor sends, what the service-role key reads before and
// after it, and what that reads once the request went through. What is expected of whom is in database-declaration.ts; a
// relation, a function or a case without a recipe here is a type error.
//
// A write that may go through works on rows made for that one probe. Every update and delete names the rows of the run by
// their ids or keys: the local database holds the author's data too.

export interface Answer {
  data: unknown;
  error: { code: string; message: string } | null;
}

type Send = (client: ApiClient) => PromiseLike<Answer>;

type Row = Record<string, unknown>;

export interface ProbeContext {
  db: ServiceClient;
  fixtures: Fixtures;
}

export interface SelectRecipe {
  /** The columns that name a row. */
  key: readonly string[];
  /** The column and the values that pick the rows of the run, for a reader who sees the rows of everybody. */
  column: string;
  values: readonly string[];
  /** The keys of those rows, and of the ones that an actor who reads their own rows only gets. */
  all: readonly string[];
  own?: readonly string[];
}

export interface WriteProbe {
  send: Send;
  /** The rows the write is about, as the service-role key reads them. */
  read: () => Promise<unknown[]>;
  /** What `read` gives once the write went through. */
  written: unknown[];
  /** For an actor who writes their own rows only: the same write about somebody else. */
  foreign?: WriteProbe;
  /** Takes away rows that a later probe must not find. */
  cleanUp?: () => Promise<unknown>;
}

export type WriteRecipe = (context: ProbeContext, actor: DbActor) => WriteProbe | Promise<WriteProbe>;

export interface RelationRecipe<Case extends string> {
  select: (context: ProbeContext) => SelectRecipe;
  insert: WriteRecipe;
  update: WriteRecipe;
  delete: WriteRecipe;
  cases: Readonly<Record<Case, WriteRecipe>>;
}

export interface CallProbe {
  send: Send;
  /** The rows the call could change, as the service-role key reads them. */
  read?: () => Promise<unknown[]>;
  /** What a result that the rows of the run decide means here: the data of the answer and the rows after the call. */
  results?: Readonly<Partial<Record<CallResult, { data: unknown; rows?: unknown[] }>>>;
}

export type CallRecipe = (context: ProbeContext, actor: DbActor) => CallProbe | Promise<CallProbe>;

export interface FunctionRecipe<Case extends string> {
  call: CallRecipe;
  cases: Readonly<Record<Case, CallRecipe>>;
}

type CaseName<Declaration> = Declaration extends { cases: infer Cases } ? keyof Cases & string : never;

/** Reads, with the service-role key, the columns of `shape` of the rows that `match` picks. */
const reading = (db: ServiceClient, table: string, shape: Row, match: Row) => () =>
  rowsOf(db.from(table).select(Object.keys(shape).join(",")).match(match));

interface Addition {
  into: string;
  row: Row;
  from?: string;
  match?: Row;
  written?: Row;
}

// No rows are asked back from an insert: that would also need the select policy, which would hide an open insert one.
function adding(db: ServiceClient, { into, row, from = into, match = row, written = row }: Addition): WriteProbe {
  return {
    send: (client) => client.from(into).insert(row),
    read: reading(db, from, written, match),
    written: [written],
  };
}

interface Target {
  table: string;
  match: Row;
  from?: string;
}

// postgrest-js leaves out a filter whose value is undefined, which would widen a write to rows the run did not make.
function filterOfTheRun(match: Row): Row {
  const values = Object.values(match);
  if (values.length === 0 || values.includes(undefined)) {
    throw new Error("an update or a delete needs a filter on the rows of the run");
  }
  return match;
}

// The changed and the removed rows are asked back, so that an empty list says that the policies hid them.
function changing(db: ServiceClient, { table, match, from = table }: Target, change: Row): WriteProbe {
  const filter = filterOfTheRun(match);
  const written = { ...filter, ...change };
  return {
    send: (client) => client.from(table).update(change).match(filter).select(Object.keys(filter)[0]),
    read: reading(db, from, written, filter),
    written: [written],
  };
}

function removing(db: ServiceClient, { table, match: unchecked, from = table }: Target): WriteProbe {
  const match = filterOfTheRun(unchecked);
  return {
    send: (client) => client.from(table).delete().match(match).select(Object.keys(match)[0]),
    read: reading(db, from, match, match),
    written: [],
  };
}

/** The roster row of the actor; for one with none of their own, and for the planner, who writes about others, another. */
function personOf({ employees }: Fixtures, actor: DbActor): string {
  if (actor === "employee") {
    return employees.employee;
  }
  return actor === "no_role" ? employees.noRole : employees.other;
}

function somebodyElse(fixtures: Fixtures, actor: DbActor): string {
  const { employee, other } = fixtures.employees;
  return personOf(fixtures, actor) === other ? employee : other;
}

/** A schedule that one probe has to itself: one cell, `person` on the roster and assigned to it. */
function spareSchedule({ db, fixtures }: ProbeContext, person: string, changes: Partial<NewSchedule> = {}) {
  return addSchedule(db, {
    label: fixtures.label(),
    shiftId: fixtures.shift.id,
    roster: [person],
    assigned: [{ employeeId: person, day: 0 }],
    ...changes,
  });
}

/** A report of an employee about days of its own that lie ahead, which they themselves could remove. */
function spareReport({ db, fixtures }: ProbeContext, employeeId: string, changes: Partial<NewAbsence> = {}) {
  return addAbsence(db, { employeeId, startDate: fixtures.day(), reportedBy: "employee", ...changes });
}

/**
 * Removes, by id, the reports that count toward the limit of an employee: those the employee entered that are not a leave
 * request. Earlier probes leave some behind, and the limit is about how many there are.
 */
async function clearReports({ db }: ProbeContext, employeeId: string): Promise<void> {
  const open = (await rowsOf(
    db
      .from("absences")
      .select("id")
      .eq("employee_id", employeeId)
      .eq("reported_by", "employee")
      .neq("type", "vacation"),
  )) as { id: string }[];
  if (open.length > 0) {
    await rowsOf(
      db
        .from("absences")
        .delete()
        .in(
          "id",
          open.map(({ id }) => id),
        ),
    );
  }
}

/** Exactly `count` reports of the employee that have not ended, added with the service-role key, which the limit does not hold back. */
async function holdReports(context: ProbeContext, employeeId: string, count: number): Promise<void> {
  await clearReports(context, employeeId);
  await Promise.all(Array.from({ length: count }, () => spareReport(context, employeeId)));
}

const byId = (ids: readonly string[], own?: readonly string[]): SelectRecipe => ({
  key: ["id"],
  column: "id",
  values: ids,
  all: ids,
  own,
});

const bySchedule = ({ fixtures }: ProbeContext, key: readonly string[], all: readonly string[]): SelectRecipe => ({
  key,
  column: "schedule_id",
  values: [fixtures.draft.id, fixtures.approved.id],
  all,
});

/** The keys of the rows that the two schedules of the run hold. */
const ofSchedules = ({ fixtures }: ProbeContext, keys: (schedule: ScheduleFixture) => string[]) =>
  [fixtures.draft, fixtures.approved].flatMap(keys);

type Writes = Pick<RelationRecipe<never>, "insert" | "update" | "delete">;

type Status = "draft" | "approved";

function staffingWrites(status: Status): Writes {
  const table = "schedule_staffing";
  const cellOfSpare = async (context: ProbeContext, actor: DbActor, day: number) => {
    const { id } = await spareSchedule(context, personOf(context.fixtures, actor), { status });
    return { schedule_id: id, shift_id: context.fixtures.shift.id, day_offset: day };
  };
  return {
    insert: async (context, actor) => {
      const match = await cellOfSpare(context, actor, 1);
      return adding(context.db, { into: table, row: { ...match, required_count: 1 }, match });
    },
    update: async (context, actor) =>
      changing(context.db, { table, match: await cellOfSpare(context, actor, 0) }, { required_count: 2 }),
    delete: async (context, actor) => removing(context.db, { table, match: await cellOfSpare(context, actor, 0) }),
  };
}

function rosterWrites(status: Status): Writes {
  const table = "schedule_employees";
  // The roster row of a spare schedule that has `person` and no assignment.
  const rosterRow = async (context: ProbeContext, person: string) => {
    const { id } = await spareSchedule(context, person, { status, assigned: [] });
    return { schedule_id: id, employee_id: person };
  };
  return {
    // The person of the actor joins a schedule that somebody else is on.
    insert: async (context, actor) => {
      const { schedule_id } = await rosterRow(context, somebodyElse(context.fixtures, actor));
      return adding(context.db, { into: table, row: { schedule_id, employee_id: personOf(context.fixtures, actor) } });
    },
    update: async (context, actor) => {
      const match = await rosterRow(context, personOf(context.fixtures, actor));
      return changing(context.db, { table, match }, { employee_id: somebodyElse(context.fixtures, actor) });
    },
    delete: async (context, actor) =>
      removing(context.db, { table, match: await rosterRow(context, personOf(context.fixtures, actor)) }),
  };
}

function assignmentWrites(status: Status): Writes {
  const table = "schedule_assignments";
  // A spare schedule with two cells: the person of the actor is on the first day and free on the second.
  const assignment = async (context: ProbeContext, actor: DbActor, day: number) => {
    const person = personOf(context.fixtures, actor);
    const { id } = await spareSchedule(context, person, { status, cells: [0, 1] });
    return { schedule_id: id, shift_id: context.fixtures.shift.id, day_offset: day, employee_id: person };
  };
  return {
    insert: async (context, actor) => {
      const row = await assignment(context, actor, 1);
      return adding(context.db, { into: table, row, written: { ...row, source: "manual" } });
    },
    update: async (context, actor) =>
      changing(context.db, { table, match: await assignment(context, actor, 0) }, { source: "generated" }),
    delete: async (context, actor) => removing(context.db, { table, match: await assignment(context, actor, 0) }),
  };
}

/** A table no session writes: a new row for a spare schedule, and a change and a removal of one that is there. */
function noSessionWrites(
  table: string,
  key: readonly string[],
  change: Row,
  rowOf: (context: ProbeContext, scheduleId: string, person: string) => Row,
): Writes {
  const newRow = async (context: ProbeContext, actor: DbActor) => {
    const person = personOf(context.fixtures, actor);
    const { id } = await spareSchedule(context, person);
    const row = rowOf(context, id, person);
    return { row, match: Object.fromEntries(key.map((column): [string, unknown] => [column, row[column]])) };
  };
  const storedRow = async (context: ProbeContext, actor: DbActor) => {
    const { row, match } = await newRow(context, actor);
    await rowsOf(context.db.from(table).insert(row));
    return match;
  };
  return {
    insert: async (context, actor) => {
      const { row, match } = await newRow(context, actor);
      return adding(context.db, { into: table, row, match, written: match });
    },
    update: async (context, actor) => changing(context.db, { table, match: await storedRow(context, actor) }, change),
    delete: async (context, actor) => removing(context.db, { table, match: await storedRow(context, actor) }),
  };
}

/** A sick leave that the actor reports or enters. The database names who entered it. */
function reporting({ db, fixtures }: ProbeContext, employeeId: string, actor: DbActor): WriteProbe {
  const day = fixtures.day();
  const row = { employee_id: employeeId, type: "sick_leave", start_date: day, end_date: day };
  return adding(db, {
    into: "absences",
    row,
    match: { employee_id: employeeId, start_date: day },
    written: { ...row, status: "approved", reported_by: actor === "employee" ? "employee" : "planner" },
  });
}

export const RELATION_RECIPES: {
  [Name in keyof typeof RELATIONS]: RelationRecipe<CaseName<(typeof RELATIONS)[Name]>>;
} = {
  "public.employees": {
    select: ({ fixtures }) => byId(Object.values(fixtures.employees), [fixtures.employees.employee]),
    insert: ({ db, fixtures }) => {
      const row = { first_name: "Access", last_name: fixtures.label(), fte_numerator: 1, fte_denominator: 1 };
      return adding(db, { into: "employees", row, match: { last_name: row.last_name } });
    },
    // The planner changes a row made for this; anybody else tries the rows of the run at once, their own and others'.
    update: async ({ db, fixtures }, actor) => {
      const ids =
        actor === "planner" ? [await addEmployee(db, fixtures.label())] : Object.values(fixtures.employees).sort();
      return {
        send: (client) => client.from("employees").update({ first_name: "Access-changed" }).in("id", ids).select("id"),
        read: () => rowsOf(db.from("employees").select("id,first_name").in("id", ids).order("id")),
        written: ids.map((id) => ({ id, first_name: "Access-changed" })),
      };
    },
    delete: async ({ db, fixtures }) =>
      removing(db, { table: "employees", match: { id: await addEmployee(db, fixtures.label()) } }),
    cases: {
      "a new e-mail for an employee with an account": ({ db, fixtures }) =>
        changing(
          db,
          { table: "employees", match: { id: fixtures.employees.employee } },
          { email: `access-${fixtures.runId}-changed@example.com` },
        ),
    },
  },

  "public.shifts": {
    select: ({ fixtures }) => byId([fixtures.shift.id]),
    insert: ({ db, fixtures }) => {
      const row = { name: fixtures.label(), start_minute: 600, end_minute: 900 };
      return adding(db, { into: "shifts", row, match: { name: row.name } });
    },
    update: async ({ db, fixtures }) =>
      changing(db, { table: "shifts", match: { id: await addShift(db, fixtures.label()) } }, { start_minute: 61 }),
    delete: async ({ db, fixtures }) =>
      removing(db, { table: "shifts", match: { id: await addShift(db, fixtures.label()) } }),
    cases: {},
  },

  "public.schedules": {
    select: ({ fixtures }) => byId([fixtures.draft.id, fixtures.approved.id]),
    insert: ({ db, fixtures }) => {
      const row = { start_date: "2090-03-06", label: fixtures.label() };
      return adding(db, { into: "schedules", row, match: { label: row.label } });
    },
    // The planner changes a draft made for this; anybody else tries the draft of the run.
    update: async (context, actor) => {
      const { db, fixtures } = context;
      const id = actor === "planner" ? (await spareSchedule(context, personOf(fixtures, actor))).id : fixtures.draft.id;
      return changing(db, { table: "schedules", match: { id } }, { label: fixtures.label() });
    },
    delete: async (context, actor) => {
      const { id } = await spareSchedule(context, personOf(context.fixtures, actor));
      return removing(context.db, { table: "schedules", match: { id } });
    },
    cases: {
      "a change of an approved schedule": async (context, actor) => {
        const { id } = await spareSchedule(context, personOf(context.fixtures, actor), { status: "approved" });
        return changing(context.db, { table: "schedules", match: { id } }, { label: context.fixtures.label() });
      },
    },
  },

  "public.schedule_staffing": {
    select: (context) =>
      bySchedule(
        context,
        ["schedule_id", "shift_id", "day_offset"],
        ofSchedules(context, ({ id, cells }) => cells.map((day) => [id, context.fixtures.shift.id, day].join("/"))),
      ),
    ...staffingWrites("draft"),
    cases: {
      "a cell added to an approved schedule": staffingWrites("approved").insert,
      "a count changed in an approved schedule": staffingWrites("approved").update,
      "a cell removed from an approved schedule": staffingWrites("approved").delete,
    },
  },

  "public.schedule_employees": {
    select: (context) =>
      bySchedule(
        context,
        ["schedule_id", "employee_id"],
        ofSchedules(context, ({ id, roster }) => roster.map((person) => [id, person].join("/"))),
      ),
    ...rosterWrites("draft"),
    cases: {
      "a person added to an approved schedule": rosterWrites("approved").insert,
      "a person removed from an approved schedule": rosterWrites("approved").delete,
    },
  },

  "public.schedule_assignments": {
    select: (context) =>
      bySchedule(
        context,
        ["schedule_id", "shift_id", "day_offset", "employee_id"],
        ofSchedules(context, ({ id, assigned }) =>
          assigned.map(({ employeeId, day }) => [id, context.fixtures.shift.id, day, employeeId].join("/")),
        ),
      ),
    ...assignmentWrites("draft"),
    cases: {
      "an assignment added to an approved schedule": assignmentWrites("approved").insert,
      "an assignment removed from an approved schedule": assignmentWrites("approved").delete,
    },
  },

  "public.schedule_approvals": {
    select: (context) => bySchedule(context, ["schedule_id"], [context.fixtures.approved.id]),
    ...noSessionWrites("schedule_approvals", ["schedule_id"], { warning_count: 1 }, (context, scheduleId) =>
      approvalRow(scheduleId, context.fixtures.accounts.planner),
    ),
    cases: {},
  },

  "public.schedule_approval_shifts": {
    select: (context) => {
      const { approved, shift } = context.fixtures;
      return bySchedule(context, ["schedule_id", "shift_id"], [[approved.id, shift.id].join("/")]);
    },
    ...noSessionWrites(
      "schedule_approval_shifts",
      ["schedule_id", "shift_id"],
      { name: "Access-changed" },
      (context, scheduleId) => shiftSnapshotRow(scheduleId, context.fixtures.shift),
    ),
    cases: {},
  },

  "public.schedule_approval_employees": {
    select: (context) => {
      const { id, roster } = context.fixtures.approved;
      return bySchedule(
        context,
        ["schedule_id", "employee_id"],
        roster.map((person) => [id, person].join("/")),
      );
    },
    ...noSessionWrites(
      "schedule_approval_employees",
      ["schedule_id", "employee_id"],
      { worked_minutes: 60 },
      (_context, scheduleId, person) => employeeSnapshotRow(scheduleId, person),
    ),
    cases: {},
  },

  // The view is written through and read back from the table under it.
  "public.schedule_summaries": {
    select: ({ fixtures }) => byId([fixtures.draft.id, fixtures.approved.id]),
    insert: ({ db, fixtures }) => {
      const row = { start_date: "2090-03-06", label: fixtures.label() };
      return adding(db, { into: "schedule_summaries", from: "schedules", row, match: { label: row.label } });
    },
    update: async (context, actor) => {
      const { id } = await spareSchedule(context, personOf(context.fixtures, actor));
      const target = { table: "schedule_summaries", from: "schedules", match: { id } };
      return changing(context.db, target, { label: context.fixtures.label() });
    },
    delete: async (context, actor) => {
      const { id } = await spareSchedule(context, personOf(context.fixtures, actor));
      return removing(context.db, { table: "schedule_summaries", from: "schedules", match: { id } });
    },
    cases: {},
  },

  "public.absences": {
    select: ({ fixtures }) =>
      byId(Object.values(fixtures.absences), [fixtures.absences.employee, fixtures.absences.requestOfEmployee]),
    insert: (context, actor) => ({
      ...reporting(context, personOf(context.fixtures, actor), actor),
      foreign: reporting(context, somebodyElse(context.fixtures, actor), actor),
    }),
    // The planner corrects a report of an employee, which takes it over. Anybody else tries, at once, one about their own
    // person and one about somebody else.
    update: async (context, actor) => {
      const { db, fixtures } = context;
      const people =
        actor === "planner" ? [fixtures.employees.other] : [personOf(fixtures, actor), somebodyElse(fixtures, actor)];
      const ids = (await Promise.all(people.map((person) => spareReport(context, person)))).sort();
      return {
        send: (client) => client.from("absences").update({ type: "sick_leave" }).in("id", ids).select("id"),
        read: () => rowsOf(db.from("absences").select("id,type,reported_by").in("id", ids).order("id")),
        written: ids.map((id) => ({ id, type: "sick_leave", reported_by: "planner" })),
      };
    },
    delete: async (context, actor) => {
      const removal = async (person: string) =>
        removing(context.db, { table: "absences", match: { id: await spareReport(context, person) } });
      return {
        ...(await removal(personOf(context.fixtures, actor))),
        foreign: await removal(somebodyElse(context.fixtures, actor)),
      };
    },
    cases: {
      "new days for a leave request that waits": async (context) => {
        const { employees } = context.fixtures;
        const id = await spareReport(context, employees.other, { type: "vacation", status: "requested" });
        // A day after the first one, so that nothing but the lock of the request can refuse it.
        return changing(context.db, { table: "absences", match: { id } }, { end_date: context.fixtures.day() });
      },
      "the removal of a leave request that waits": async (context) => {
        const { employees } = context.fixtures;
        const id = await spareReport(context, employees.other, { type: "vacation", status: "requested" });
        return removing(context.db, { table: "absences", match: { id } });
      },
      "a tenth report that has not ended": async (context, actor) => {
        const employeeId = context.fixtures.employees.employee;
        await holdReports(context, employeeId, 9);
        return { ...reporting(context, employeeId, actor), cleanUp: () => clearReports(context, employeeId) };
      },
      "an eleventh report that has not ended": async (context, actor) => {
        const employeeId = context.fixtures.employees.employee;
        await holdReports(context, employeeId, 10);
        return { ...reporting(context, employeeId, actor), cleanUp: () => clearReports(context, employeeId) };
      },
    },
  },
};

const calling = (name: string, args?: Row): CallProbe => ({ send: (client) => client.rpc(name, args) });

/** PostgREST offers no function that returns `trigger`, so each of them is asked the same way. */
export const triggerRecipe = (name: string): FunctionRecipe<never> => ({ call: () => calling(name), cases: {} });

/** The arguments of a save of one cell of the shift of the run and one person. */
function savedSchedule(
  { shift }: Fixtures,
  scheduleId: string | null,
  startDate: string,
  label: string,
  person: string,
) {
  return {
    p_schedule_id: scheduleId,
    p_start_date: startDate,
    p_label: label,
    p_staffing: [{ shiftId: shift.id, dayOffset: 0, requiredCount: 1 }],
    p_employee_ids: [person],
    p_removal_token: null,
  };
}

type Callable = typeof RPC_FUNCTIONS & typeof PLATFORM_FUNCTIONS;

export const FUNCTION_RECIPES: { [Name in keyof Callable]: FunctionRecipe<CaseName<Callable[Name]>> } = {
  "public.current_app_role": { call: () => calling("current_app_role"), cases: {} },
  "public.is_planner": { call: () => calling("is_planner"), cases: {} },
  "public.schedule_is_draft": {
    call: ({ fixtures }) => calling("schedule_is_draft", { p_schedule_id: fixtures.approved.id }),
    cases: {},
  },
  "public.save_schedule": {
    // The same cells and people under another label, so nothing is removed and no token is asked for.
    call: async (context, actor) => {
      const { db, fixtures } = context;
      const person = personOf(fixtures, actor);
      const { id, startDate } = await spareSchedule(context, person);
      const label = fixtures.label();
      return {
        ...calling("save_schedule", savedSchedule(fixtures, id, startDate, label, person)),
        read: () => rowsOf(db.from("schedules").select("id,label").eq("id", id)),
        results: { done: { data: id, rows: [{ id, label }] } },
      };
    },
    cases: {
      "a new schedule": ({ db, fixtures }, actor) => {
        const label = fixtures.label();
        const args = savedSchedule(fixtures, null, "2090-03-06", label, personOf(fixtures, actor));
        return {
          ...calling("save_schedule", args),
          read: () => rowsOf(db.from("schedules").select("label,status").eq("label", label)),
          results: { done: { data: expect.any(String) as unknown, rows: [{ label, status: "draft" }] } },
        };
      },
    },
  },
  "public.approve_schedule": {
    call: () =>
      calling("approve_schedule", {
        p_schedule_id: randomUUID(),
        p_inputs: {},
        p_violations: [],
        p_confirmed_keys: [],
        p_workload: [],
      }),
    cases: {},
  },
  "public.create_schedule_version": {
    call: () => calling("create_schedule_version", { p_schedule_id: randomUUID() }),
    cases: {},
  },
  "public.discard_schedule_version": {
    call: () => calling("discard_schedule_version", { p_schedule_id: randomUUID() }),
    cases: {},
  },
  "public.decide_leave_request": {
    call: () => calling("decide_leave_request", { p_absence_id: randomUUID(), p_decision: "approved" }),
    cases: {
      "a request that waits": async (context, actor) => {
        const { db, fixtures } = context;
        const person = personOf(fixtures, actor);
        const id = await spareReport(context, person, { type: "vacation", status: "requested" });
        return {
          ...calling("decide_leave_request", { p_absence_id: id, p_decision: "approved" }),
          read: () => rowsOf(db.from("absences").select("id,status").eq("id", id)),
          results: { done: { data: null, rows: [{ id, status: "approved" }] } },
        };
      },
    },
  },
  "public.mark_account_active": {
    call: async ({ db, fixtures }) => {
      const ids = Object.values(fixtures.employees).sort();
      // Nobody is active before a call, whatever an earlier one did.
      await rowsOf(db.from("employees").update({ activated_at: null }).in("id", ids));
      const activated = (who: string | null) =>
        ids.map((id) => ({ id, activated_at: id === who ? (expect.any(String) as unknown) : null }));
      return {
        ...calling("mark_account_active"),
        read: () => rowsOf(db.from("employees").select("id,activated_at").in("id", ids).order("id")),
        results: {
          own: { data: null, rows: activated(fixtures.employees.employee) },
          nothing: { data: null, rows: activated(null) },
        },
      };
    },
    cases: {},
  },
  "public.my_schedule": {
    call: ({ fixtures }) => {
      const { approved, shift, employees } = fixtures;
      const own = approved.assigned
        .filter(({ employeeId }) => employeeId === employees.employee)
        .map(({ day }) => ({
          schedule_id: approved.id,
          start_date: approved.startDate,
          approved_at: expect.any(String) as unknown,
          day_offset: day,
          shift_name: shift.name,
          start_minute: shift.startMinute,
          end_minute: shift.endMinute,
          changed: false,
          on_roster: true,
        }));
      return {
        ...calling("my_schedule", { p_since: "2020-01-01" }),
        results: { own: { data: own }, nothing: { data: [] } },
      };
    },
    cases: {},
  },
  "graphql_public.graphql": {
    call: () => ({
      send: (client) => client.schema("graphql_public").rpc("graphql", { query: "{ __typename }" }),
    }),
    cases: {},
  },
};

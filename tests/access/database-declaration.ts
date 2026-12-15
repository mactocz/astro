// Who is meant to reach what in the database through the API: every object of the exposed schemas, with its grants, row
// level security, policies and triggers, and what a request then gives each actor. Written from the migrations, CLAUDE.md
// and context/foundation/prd.md, not from a dump of the catalog or from what the database answers, so that the tests
// which compare them are not the database confirming itself. A new, dropped or changed object, grant or policy is declared
// here on purpose: `database-catalog.test.ts` (`npm run test:access`) fails until it is, and
// `database-behaviour.test.ts` asks for every cell. `anon` is named for no relation and for no function of the project:
// without a token there is nothing to reach.

import type { ApiRole } from "./support/catalog";

/**
 * Who probes the database through the API. `no_role` is an account without a role although an employee row is linked to
 * it, `employee` an account with such a row and `employee_unlinked` one without.
 */
export const DB_ACTORS = ["anonymous", "no_role", "employee", "employee_unlinked", "planner"] as const;

export type DbActor = (typeof DB_ACTORS)[number];

export type ByActor<Outcome> = Readonly<Record<DbActor, Outcome>>;

export type Operation = "select" | "insert" | "update" | "delete";

/**
 * What a request on a relation gives an actor. `no_grant`: no privilege (42501). `hidden`: the policies hide the rows, so
 * a read is empty and a write touches nothing, without an error. `rls_refused`: a policy refuses the new row (42501).
 * `own`: the rows of the actor and none of anybody else's. `all`: every row, and the write goes through. `PT409`, `PT429`:
 * a trigger refuses.
 */
export type RelationOutcome = "no_grant" | "hidden" | "rls_refused" | "own" | "all" | "PT409" | "PT429";

/** A result that the rows of a run decide. `own`: the caller's own rows. `done`: the call does what it is for. */
export type CallResult = "own" | "nothing" | "done";

/**
 * What a call of a function gives an actor. `no_execute`: no EXECUTE (42501). `not_exposed`: PostgREST offers no such
 * function (PGRST202). `returns`: that value. `raises`: the error of the body, or of a policy inside it.
 */
export type FunctionOutcome =
  | "no_execute"
  | "not_exposed"
  | CallResult
  | { readonly returns: unknown }
  | { readonly raises: string; readonly message: string };

/** What a role gets on rows that a condition beside the role holds back. */
export interface RelationCase {
  operation: Exclude<Operation, "select">;
  outcomes: Readonly<Partial<ByActor<RelationOutcome>>>;
  /** The message of the trigger that refuses. */
  message?: string;
}

/** The whole relation, or these columns of it. A privilege that is not named is not held. */
export type Scope = "all" | readonly string[];

export type Privilege = "SELECT" | "INSERT" | "UPDATE" | "DELETE";

export type Grants = Readonly<Partial<Record<ApiRole, Readonly<Partial<Record<Privilege, Scope>>>>>>;

export interface PolicyDeclaration {
  command: "SELECT" | "INSERT" | "UPDATE" | "DELETE";
  permissive: boolean;
  roles: readonly string[];
  /** The conditions in full, as Postgres writes them back under an empty search_path. */
  using: string | null;
  withCheck: string | null;
}

/** A row trigger, which fires as usual. */
export interface TriggerDeclaration {
  /** When it fires, such as "BEFORE UPDATE OF email". */
  timing: string;
  when: string;
  /** A function of `public` with no arguments. */
  function: string;
}

export interface RelationDeclaration {
  kind: "table" | "view";
  rls: boolean;
  securityInvoker: boolean;
  grants: Grants;
  /**
   * Every column, for a table an employee reads: SELECT is held on the whole table, so a column added to it is one they
   * read in their own rows.
   */
  columns?: readonly string[];
  policies: Readonly<Record<string, PolicyDeclaration>>;
  triggers?: Readonly<Record<string, TriggerDeclaration>>;
  /** What each actor gets for each operation: the grants and the policies above, seen from a request. */
  behaviour: Readonly<Record<Operation, ByActor<RelationOutcome>>>;
  cases?: Readonly<Record<string, RelationCase>>;
}

export interface FunctionDeclaration {
  /** The identity arguments, names and types. */
  args: string;
  /** The full result type: the columns too, for a function that returns a table. */
  result: string;
  securityDefiner: boolean;
  /** Which of the two roles of the API hold EXECUTE. */
  execute: readonly ApiRole[];
  /** What a call gives each actor. */
  behaviour: ByActor<FunctionOutcome>;
  /** Further calls of the same function that are answered otherwise. */
  cases?: Readonly<Record<string, Readonly<Partial<ByActor<FunctionOutcome>>>>>;
}

/** `[api] schemas` of supabase/config.toml. */
export const EXPOSED_SCHEMAS: readonly string[] = ["graphql_public", "public"];

// The conditions of the policies and triggers, from the parts the migrations build them of.
const and = (...conditions: string[]) => `(${conditions.join(" AND ")})`;
const or = (...conditions: string[]) => `(${conditions.join(" OR ")})`;

const PLANNER = "( SELECT public.is_planner() AS is_planner)";
const EMPLOYEE = "(( SELECT public.current_app_role() AS current_app_role) = 'employee'::text)";
const CALLER = "( SELECT auth.uid() AS uid)";
/** On employees: the row linked to the account of the caller. */
const OWN_ACCOUNT = `(user_id = ${CALLER})`;
/** On a table with employee_id: the rows of the employee row linked to the account of the caller. */
const OWN_ROWS = `(employee_id IN ( SELECT employees.id FROM public.employees WHERE (employees.user_id = ${CALLER})))`;
/** An approved schedule is locked. */
const PLANNER_ON_DRAFT = and(PLANNER, "public.schedule_is_draft(schedule_id)");
/** "Today" is the day in Europe/Warsaw, as the app takes it. */
const FROM_TODAY = "(start_date >= ((now() AT TIME ZONE 'Europe/Warsaw'::text))::date)";
const REPORTED_BY_EMPLOYEE = "(reported_by = 'employee'::text)";

const CHANGED_ABSENCE = or(
  or("(old.type IS DISTINCT FROM new.type)", "(old.start_date IS DISTINCT FROM new.start_date)"),
  "(old.end_date IS DISTINCT FROM new.end_date)",
);
/** A leave request, waiting or decided: a vacation that waits or that the employee asked for. */
const LEAVE_REQUEST = [
  "public.is_planner()",
  "(old.type = 'vacation'::text)",
  or("(old.status = 'requested'::text)", "(old.reported_by = 'employee'::text)"),
];

const policy = (
  command: PolicyDeclaration["command"],
  using: string | null,
  withCheck: string | null,
): PolicyDeclaration => ({ command, permissive: true, roles: ["authenticated"], using, withCheck });

const forSelect = (using: string) => policy("SELECT", using, null);
const forInsert = (withCheck: string) => policy("INSERT", null, withCheck);
const forUpdate = (condition: string) => policy("UPDATE", condition, condition);
const forDelete = (using: string) => policy("DELETE", using, null);

/** The same for every actor. */
const everyone = <Outcome>(outcome: Outcome): ByActor<Outcome> => ({
  anonymous: outcome,
  no_role: outcome,
  employee: outcome,
  employee_unlinked: outcome,
  planner: outcome,
});

/** Nothing without a token, `others` for a signed-in user who is no planner, and every row for the planner. */
const plannerOnly = (others: "hidden" | "rls_refused"): ByActor<RelationOutcome> => ({
  anonymous: "no_grant",
  no_role: others,
  employee: others,
  employee_unlinked: others,
  planner: "all",
});

const NO_GRANT = everyone<RelationOutcome>("no_grant");

/** A table of the planner's alone that is read, added to and changed, and that nobody removes from. */
const PLANNER_KEEPS = {
  select: plannerOnly("hidden"),
  insert: plannerOnly("rls_refused"),
  update: plannerOnly("hidden"),
  delete: NO_GRANT,
};

/** What the planner reads and no session writes. */
const PLANNER_READS = { select: plannerOnly("hidden"), insert: NO_GRANT, update: NO_GRANT, delete: NO_GRANT };

/** A table with row level security. */
const TABLE = { kind: "table", rls: true, securityInvoker: false } as const;

/** What the planner reads and no session writes. */
const READ_ONLY: Grants = { authenticated: { SELECT: "all" } };

/** The columns of the roster: all a session writes of an employee. */
const ROSTER_COLUMNS = ["first_name", "last_name", "email", "fte_numerator", "fte_denominator"];

export const RELATIONS = {
  "public.employees": {
    ...TABLE,
    columns: [
      "id",
      "first_name",
      "last_name",
      "email",
      "fte_numerator",
      "fte_denominator",
      "created_at",
      "user_id",
      "invited_at",
      "activated_at",
    ],
    // user_id and invited_at are written with the service-role key only, activated_at by mark_account_active. Nobody
    // removes an employee through the API.
    grants: { authenticated: { SELECT: "all", INSERT: ROSTER_COLUMNS, UPDATE: ROSTER_COLUMNS } },
    policies: {
      "planner can select employees": forSelect(PLANNER),
      "planner can insert employees": forInsert(PLANNER),
      "planner can update employees": forUpdate(PLANNER),
      "employee can select own employee row": forSelect(and(EMPLOYEE, OWN_ACCOUNT)),
    },
    triggers: {
      // The address of an employee with an account is the address of that account.
      employees_keep_account_email: {
        timing: "BEFORE UPDATE OF email",
        when: and("(old.user_id IS NOT NULL)", "(new.user_id IS NOT NULL)", "(old.email IS DISTINCT FROM new.email)"),
        function: "employees_keep_account_email",
      },
    },
    // An employee reads their own row and changes nothing.
    behaviour: { ...PLANNER_KEEPS, select: { ...plannerOnly("hidden"), employee: "own" } },
    cases: {
      "a new e-mail for an employee with an account": {
        operation: "update",
        outcomes: { planner: "PT409" },
        message: "employees: the e-mail of an employee with an account cannot change",
      },
    },
  },

  "public.shifts": {
    ...TABLE,
    // Update is held on the whole table (an accepted risk). Nobody removes a shift through the API.
    grants: { authenticated: { SELECT: "all", INSERT: "all", UPDATE: "all" } },
    policies: {
      "planner can select shifts": forSelect(PLANNER),
      "planner can insert shifts": forInsert(PLANNER),
      "planner can update shifts": forUpdate(PLANNER),
    },
    behaviour: PLANNER_KEEPS,
  },

  "public.schedules": {
    ...TABLE,
    // status, series_id and version are written by the functions alone, and nobody deletes a schedule through the API.
    grants: { authenticated: { SELECT: "all", INSERT: ["start_date", "label"], UPDATE: ["start_date", "label"] } },
    policies: {
      "planner can select schedules": forSelect(PLANNER),
      "planner can insert schedules": forInsert(PLANNER),
      "planner can update schedules": forUpdate(and(PLANNER, "(status = 'draft'::text)")),
    },
    triggers: {
      schedules_keep_version_start_date: {
        timing: "BEFORE UPDATE OF start_date",
        when: and("(old.version > 1)", "(old.start_date IS DISTINCT FROM new.start_date)"),
        function: "schedules_keep_version_start_date",
      },
    },
    behaviour: PLANNER_KEEPS,
    cases: {
      "a change of an approved schedule": { operation: "update", outcomes: { planner: "hidden" } },
    },
  },

  "public.schedule_staffing": {
    ...TABLE,
    // A cell is its shift and day: only its count changes in place.
    grants: { authenticated: { SELECT: "all", INSERT: "all", UPDATE: ["required_count"], DELETE: "all" } },
    policies: {
      "planner can select schedule_staffing": forSelect(PLANNER),
      "planner can insert schedule_staffing": forInsert(PLANNER_ON_DRAFT),
      "planner can update schedule_staffing": forUpdate(PLANNER_ON_DRAFT),
      "planner can delete schedule_staffing": forDelete(PLANNER_ON_DRAFT),
    },
    behaviour: { ...PLANNER_KEEPS, delete: plannerOnly("hidden") },
    cases: {
      "a cell added to an approved schedule": { operation: "insert", outcomes: { planner: "rls_refused" } },
      "a count changed in an approved schedule": { operation: "update", outcomes: { planner: "hidden" } },
      "a cell removed from an approved schedule": { operation: "delete", outcomes: { planner: "hidden" } },
    },
  },

  "public.schedule_employees": {
    ...TABLE,
    grants: { authenticated: { SELECT: "all", INSERT: "all", DELETE: "all" } },
    policies: {
      "planner can select schedule_employees": forSelect(PLANNER),
      "planner can insert schedule_employees": forInsert(PLANNER_ON_DRAFT),
      "planner can delete schedule_employees": forDelete(PLANNER_ON_DRAFT),
    },
    behaviour: { ...PLANNER_KEEPS, update: NO_GRANT, delete: plannerOnly("hidden") },
    cases: {
      "a person added to an approved schedule": { operation: "insert", outcomes: { planner: "rls_refused" } },
      "a person removed from an approved schedule": { operation: "delete", outcomes: { planner: "hidden" } },
    },
  },

  "public.schedule_assignments": {
    ...TABLE,
    // No update: an entry is taken off and another added.
    grants: { authenticated: { SELECT: "all", INSERT: "all", DELETE: "all" } },
    policies: {
      "planner can select schedule_assignments": forSelect(PLANNER),
      "planner can insert schedule_assignments": forInsert(PLANNER_ON_DRAFT),
      "planner can delete schedule_assignments": forDelete(PLANNER_ON_DRAFT),
    },
    behaviour: { ...PLANNER_KEEPS, update: NO_GRANT, delete: plannerOnly("hidden") },
    cases: {
      "an assignment added to an approved schedule": { operation: "insert", outcomes: { planner: "rls_refused" } },
      "an assignment removed from an approved schedule": { operation: "delete", outcomes: { planner: "hidden" } },
    },
  },

  // The record of an approval and its snapshot are written by approve_schedule alone. An employee has no policy: the
  // findings name the kind of an absence, sick leave included.
  "public.schedule_approvals": {
    ...TABLE,
    grants: READ_ONLY,
    policies: { "planner can select schedule_approvals": forSelect(PLANNER) },
    behaviour: PLANNER_READS,
  },

  "public.schedule_approval_shifts": {
    ...TABLE,
    grants: READ_ONLY,
    policies: { "planner can select schedule_approval_shifts": forSelect(PLANNER) },
    behaviour: PLANNER_READS,
  },

  "public.schedule_approval_employees": {
    ...TABLE,
    grants: READ_ONLY,
    policies: { "planner can select schedule_approval_employees": forSelect(PLANNER) },
    behaviour: PLANNER_READS,
  },

  // A view has no row level security of its own: with security_invoker the policies of its tables decide.
  "public.schedule_summaries": {
    kind: "view",
    rls: false,
    securityInvoker: true,
    grants: READ_ONLY,
    policies: {},
    behaviour: PLANNER_READS,
  },

  "public.absences": {
    ...TABLE,
    columns: ["id", "employee_id", "type", "status", "start_date", "end_date", "created_at", "reported_by"],
    // No session writes status or reported_by, and the person of an absence does not change.
    grants: {
      authenticated: {
        SELECT: "all",
        INSERT: ["employee_id", "type", "start_date", "end_date"],
        UPDATE: ["type", "start_date", "end_date"],
        DELETE: "all",
      },
    },
    policies: {
      "planner can select absences": forSelect(PLANNER),
      "planner can insert absences": forInsert(PLANNER),
      "planner can update absences": forUpdate(PLANNER),
      "planner can delete absences": forDelete(PLANNER),
      // The employee reads their own, reports a sick leave or another absence, or asks for leave, from today on, and
      // takes back what has not started yet and, for leave, is not decided. There is no update.
      "employee can select own absences": forSelect(and(EMPLOYEE, OWN_ROWS)),
      "employee can insert own absences": forInsert(
        and(
          EMPLOYEE,
          OWN_ROWS,
          or(
            and("(type = ANY (ARRAY['sick_leave'::text, 'other'::text]))", "(status = 'approved'::text)"),
            and("(type = 'vacation'::text)", "(status = 'requested'::text)"),
          ),
          REPORTED_BY_EMPLOYEE,
          FROM_TODAY,
        ),
      ),
      "employee can delete own absences": forDelete(
        and(
          EMPLOYEE,
          OWN_ROWS,
          REPORTED_BY_EMPLOYEE,
          FROM_TODAY,
          or("(type <> 'vacation'::text)", "(status = 'requested'::text)"),
        ),
      ),
    },
    triggers: {
      absences_limit_employee_reports: {
        timing: "BEFORE INSERT",
        when: "(public.current_app_role() = 'employee'::text)",
        function: "absences_limit_employee_reports",
      },
      absences_mark_vacation_requested: {
        timing: "BEFORE INSERT",
        when: and("(public.current_app_role() = 'employee'::text)", "(new.type = 'vacation'::text)"),
        function: "absences_mark_vacation_requested",
      },
      // A correction of the planner takes a report over.
      absences_planner_takes_over: {
        timing: "BEFORE UPDATE",
        when: and("public.is_planner()", CHANGED_ABSENCE),
        function: "absences_planner_takes_over",
      },
      // The planner neither changes nor removes a leave request.
      absences_keep_leave_requests_on_update: {
        timing: "BEFORE UPDATE",
        when: and(...LEAVE_REQUEST, CHANGED_ABSENCE),
        function: "absences_keep_leave_requests",
      },
      absences_keep_leave_requests_on_delete: {
        timing: "BEFORE DELETE",
        when: and(...LEAVE_REQUEST),
        function: "absences_keep_leave_requests",
      },
    },
    // An employee reads, adds and removes their own, and changes nothing; the planner does all four.
    behaviour: {
      select: { ...plannerOnly("hidden"), employee: "own" },
      insert: { ...plannerOnly("rls_refused"), employee: "own" },
      update: plannerOnly("hidden"),
      delete: { ...plannerOnly("hidden"), employee: "own" },
    },
    cases: {
      "new days for a leave request that waits": {
        operation: "update",
        outcomes: { planner: "PT409" },
        message: "absences: a leave request cannot be changed or removed",
      },
      "the removal of a leave request that waits": {
        operation: "delete",
        outcomes: { planner: "PT409" },
        message: "absences: a leave request cannot be changed or removed",
      },
      // The limit is ten: the tenth goes through, which the eleventh below needs as its other side.
      "a tenth report that has not ended": { operation: "insert", outcomes: { employee: "own" } },
      "an eleventh report that has not ended": {
        operation: "insert",
        outcomes: { employee: "PT429" },
        message: "absences: an employee may have at most 10 reported absences that have not ended",
      },
    },
  },
} satisfies Record<string, RelationDeclaration>;

const SIGNED_IN: readonly ApiRole[] = ["authenticated"];

/** What my_schedule returns is what every employee can read, so it is listed column by column. */
const MY_SCHEDULE_COLUMNS = [
  "schedule_id uuid",
  "start_date date",
  "approved_at timestamp with time zone",
  "day_offset smallint",
  "shift_name text",
  "start_minute smallint",
  "end_minute smallint",
  "changed boolean",
  "on_roster boolean",
];

const raises = (code: string, message: string): FunctionOutcome => ({ raises: code, message });

const SCHEDULE_NOT_FOUND = raises("PT404", "Schedule not found");

/** No EXECUTE without a token, `others` for a signed-in user who is no planner. */
const plannerCall = (others: FunctionOutcome, planner: FunctionOutcome): ByActor<FunctionOutcome> => ({
  anonymous: "no_execute",
  no_role: others,
  employee: others,
  employee_unlinked: others,
  planner,
});

/** The employee's own; nothing for anybody else who is signed in, the planner too. */
const EMPLOYEES_OWN: ByActor<FunctionOutcome> = {
  anonymous: "no_execute",
  no_role: "nothing",
  employee: "own",
  employee_unlinked: "nothing",
  planner: "nothing",
};

/** The functions a signed-in user can call over the API. */
export const RPC_FUNCTIONS = {
  "public.current_app_role": {
    args: "",
    result: "text",
    securityDefiner: false,
    execute: SIGNED_IN,
    behaviour: {
      anonymous: "no_execute",
      no_role: { returns: null },
      employee: { returns: "employee" },
      employee_unlinked: { returns: "employee" },
      planner: { returns: "planner" },
    },
  },
  "public.is_planner": {
    args: "",
    result: "boolean",
    securityDefiner: false,
    execute: SIGNED_IN,
    behaviour: plannerCall({ returns: false }, { returns: true }),
  },
  // Asked about an approved schedule. A caller who does not see it is answered as for an id that has no schedule.
  "public.schedule_is_draft": {
    args: "p_schedule_id uuid",
    result: "boolean",
    securityDefiner: false,
    execute: SIGNED_IN,
    behaviour: plannerCall({ returns: true }, { returns: false }),
  },
  // Asked to save a draft that is there. It runs with the rights of the caller, so the policies decide.
  "public.save_schedule": {
    args: "p_schedule_id uuid, p_start_date date, p_label text, p_staffing jsonb, p_employee_ids jsonb, p_removal_token text",
    result: "uuid",
    securityDefiner: false,
    execute: SIGNED_IN,
    behaviour: plannerCall(SCHEDULE_NOT_FOUND, "done"),
    cases: {
      "a new schedule": plannerCall(
        raises("42501", 'new row violates row-level security policy for table "schedules"'),
        "done",
      ),
    },
  },
  // The six that are security definer bypass row level security: the body of each is what stops the wrong caller.
  // Those of the planner are asked about an id that no row has.
  "public.approve_schedule": {
    args: "p_schedule_id uuid, p_inputs jsonb, p_violations jsonb, p_confirmed_keys jsonb, p_workload jsonb",
    result: "timestamp with time zone",
    securityDefiner: true,
    execute: SIGNED_IN,
    behaviour: plannerCall(raises("42501", "Only a planner can approve a schedule"), SCHEDULE_NOT_FOUND),
  },
  "public.create_schedule_version": {
    args: "p_schedule_id uuid",
    result: "uuid",
    securityDefiner: true,
    execute: SIGNED_IN,
    behaviour: plannerCall(raises("42501", "Only a planner can create a schedule version"), SCHEDULE_NOT_FOUND),
  },
  "public.discard_schedule_version": {
    args: "p_schedule_id uuid",
    result: "void",
    securityDefiner: true,
    execute: SIGNED_IN,
    behaviour: plannerCall(raises("42501", "Only a planner can discard a schedule version"), SCHEDULE_NOT_FOUND),
  },
  "public.decide_leave_request": {
    args: "p_absence_id uuid, p_decision text",
    result: "void",
    securityDefiner: true,
    execute: SIGNED_IN,
    behaviour: plannerCall(
      raises("42501", "decide_leave_request: only a planner can decide about a leave request"),
      raises("PT404", "decide_leave_request: absence not found"),
    ),
    cases: {
      // Of the actor's own person where there is one: nobody approves their own leave.
      "a request that waits": plannerCall(
        raises("42501", "decide_leave_request: only a planner can decide about a leave request"),
        "done",
      ),
    },
  },
  "public.mark_account_active": {
    args: "",
    result: "void",
    securityDefiner: true,
    execute: SIGNED_IN,
    behaviour: EMPLOYEES_OWN,
  },
  "public.my_schedule": {
    args: "p_since date",
    result: `TABLE(${MY_SCHEDULE_COLUMNS.join(", ")})`,
    securityDefiner: true,
    execute: SIGNED_IN,
    behaviour: EMPLOYEES_OWN,
  },
} satisfies Record<string, FunctionDeclaration>;

// Default privileges leave EXECUTE on a trigger function with both roles (and PUBLIC). It gives nothing: Postgres runs a
// function that returns `trigger` from a trigger only, so nobody can call it (accepted rather than revoked).
const TRIGGER_FUNCTION: FunctionDeclaration = {
  args: "",
  result: "trigger",
  securityDefiner: false,
  execute: ["anon", "authenticated"],
  behaviour: everyone<FunctionOutcome>("not_exposed"),
};

export const TRIGGER_FUNCTIONS = {
  "public.employees_keep_account_email": TRIGGER_FUNCTION,
  "public.schedules_keep_version_start_date": TRIGGER_FUNCTION,
  "public.absences_limit_employee_reports": TRIGGER_FUNCTION,
  "public.absences_mark_vacation_requested": TRIGGER_FUNCTION,
  "public.absences_planner_takes_over": TRIGGER_FUNCTION,
  "public.absences_keep_leave_requests": TRIGGER_FUNCTION,
} satisfies Record<string, FunctionDeclaration>;

/**
 * Made by Supabase itself, not by a migration: the GraphQL entry point of the exposed schema graphql_public. Without the
 * extension pg_graphql it answers every caller, anon included, with "not enabled" and reads nothing, and it runs with
 * the rights of the caller.
 */
export const PLATFORM_FUNCTIONS = {
  "graphql_public.graphql": {
    args: '"operationName" text, query text, variables jsonb, extensions jsonb',
    result: "jsonb",
    securityDefiner: false,
    execute: ["anon", "authenticated"],
    behaviour: everyone<FunctionOutcome>({
      returns: { errors: [{ message: "pg_graphql extension is not enabled." }] },
    }),
  },
} satisfies Record<string, FunctionDeclaration>;

/**
 * What Realtime and logical replication send out. Supabase makes this one empty; a table added to it has its changes
 * published.
 */
export const PUBLICATIONS: Readonly<Record<string, { allTables: boolean; tables: readonly string[] }>> = {
  supabase_realtime: { allTables: false, tables: [] },
};

/** Storage buckets, by id. The project has none. */
export const BUCKETS: Readonly<Record<string, { public: boolean }>> = {};

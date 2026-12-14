// Who is meant to reach what in the database through the API: every object of the exposed schemas, with its grants, row
// level security, policies and triggers. Written from the migrations, CLAUDE.md and context/foundation/prd.md, not from
// a dump of the catalog, so that the test which compares the two is not the database confirming itself. A new, dropped
// or changed object, grant or policy is declared here on purpose: `database-catalog.test.ts` (`npm run test:access`)
// fails until it is. `anon` is named for no relation and for no function of the project: without a token there is
// nothing to reach.

import type { ApiRole } from "./support/catalog";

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
}

export interface FunctionDeclaration {
  /** The identity arguments, names and types. */
  args: string;
  /** The full result type: the columns too, for a function that returns a table. */
  result: string;
  securityDefiner: boolean;
  /** Which of the two roles of the API hold EXECUTE. */
  execute: readonly ApiRole[];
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
  },

  "public.schedule_employees": {
    ...TABLE,
    grants: { authenticated: { SELECT: "all", INSERT: "all", DELETE: "all" } },
    policies: {
      "planner can select schedule_employees": forSelect(PLANNER),
      "planner can insert schedule_employees": forInsert(PLANNER_ON_DRAFT),
      "planner can delete schedule_employees": forDelete(PLANNER_ON_DRAFT),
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
  },

  // The record of an approval and its snapshot are written by approve_schedule alone. An employee has no policy: the
  // findings name the kind of an absence, sick leave included.
  "public.schedule_approvals": {
    ...TABLE,
    grants: READ_ONLY,
    policies: { "planner can select schedule_approvals": forSelect(PLANNER) },
  },

  "public.schedule_approval_shifts": {
    ...TABLE,
    grants: READ_ONLY,
    policies: { "planner can select schedule_approval_shifts": forSelect(PLANNER) },
  },

  "public.schedule_approval_employees": {
    ...TABLE,
    grants: READ_ONLY,
    policies: { "planner can select schedule_approval_employees": forSelect(PLANNER) },
  },

  // A view has no row level security of its own: with security_invoker the policies of its tables decide.
  "public.schedule_summaries": {
    kind: "view",
    rls: false,
    securityInvoker: true,
    grants: READ_ONLY,
    policies: {},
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

/** The functions a signed-in user can call over the API. */
export const RPC_FUNCTIONS = {
  "public.current_app_role": { args: "", result: "text", securityDefiner: false, execute: SIGNED_IN },
  "public.is_planner": { args: "", result: "boolean", securityDefiner: false, execute: SIGNED_IN },
  "public.schedule_is_draft": {
    args: "p_schedule_id uuid",
    result: "boolean",
    securityDefiner: false,
    execute: SIGNED_IN,
  },
  "public.save_schedule": {
    args: "p_schedule_id uuid, p_start_date date, p_label text, p_staffing jsonb, p_employee_ids jsonb, p_removal_token text",
    result: "uuid",
    securityDefiner: false,
    execute: SIGNED_IN,
  },
  // The six that are security definer bypass row level security: the body of each is what stops the wrong caller.
  "public.approve_schedule": {
    args: "p_schedule_id uuid, p_inputs jsonb, p_violations jsonb, p_confirmed_keys jsonb, p_workload jsonb",
    result: "timestamp with time zone",
    securityDefiner: true,
    execute: SIGNED_IN,
  },
  "public.create_schedule_version": {
    args: "p_schedule_id uuid",
    result: "uuid",
    securityDefiner: true,
    execute: SIGNED_IN,
  },
  "public.discard_schedule_version": {
    args: "p_schedule_id uuid",
    result: "void",
    securityDefiner: true,
    execute: SIGNED_IN,
  },
  "public.decide_leave_request": {
    args: "p_absence_id uuid, p_decision text",
    result: "void",
    securityDefiner: true,
    execute: SIGNED_IN,
  },
  "public.mark_account_active": { args: "", result: "void", securityDefiner: true, execute: SIGNED_IN },
  "public.my_schedule": {
    args: "p_since date",
    result: `TABLE(${MY_SCHEDULE_COLUMNS.join(", ")})`,
    securityDefiner: true,
    execute: SIGNED_IN,
  },
} satisfies Record<string, FunctionDeclaration>;

// Default privileges leave EXECUTE on a trigger function with both roles (and PUBLIC). It gives nothing: Postgres runs a
// function that returns `trigger` from a trigger only, so nobody can call it (accepted rather than revoked).
const TRIGGER_FUNCTION: FunctionDeclaration = {
  args: "",
  result: "trigger",
  securityDefiner: false,
  execute: ["anon", "authenticated"],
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

import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { readLocalSupabaseEnv } from "../../scripts/local-supabase.mjs";
import { readRun, type Run } from "./run";

// The database of the browser tests: the data of a test is made with the token of the planner, as the app would make it,
// and is read back and removed with the service-role key, which does not go through the app or RLS. The local database
// is never reset (it holds the author's data): every row of the tests starts with "E2E-" and every account with "e2e-",
// prefixes of their own beside those of the smoke test.

const env = () => readLocalSupabaseEnv(process.env, ["SUPABASE_URL", "SUPABASE_KEY", "SUPABASE_SERVICE_ROLE_KEY"]);

const STATELESS = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

function serviceClient() {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = env();
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, STATELESS);
}

// A failed call stops the test with the message of the database.
function done(what: string, { error }: { error: { message: string } | null }): void {
  if (error) {
    throw new Error(`${what}: ${error.message}`);
  }
}

// The data of a call that has to answer with some. The project has no generated types of the database, so the caller
// says what it expects.
function dataOf<Data>(what: string, answer: { data: Data | null; error: { message: string } | null }): Data {
  done(what, answer);
  if (answer.data === null) {
    throw new Error(`${what}: the answer holds no data`);
  }
  return answer.data;
}

export async function createPlanner(runId: number): Promise<Run> {
  const run = { id: runId, email: `e2e-${runId}@example.com`, password: `E2e-${randomUUID()}` };
  const { error } = await serviceClient().auth.admin.createUser({
    email: run.email,
    password: run.password,
    email_confirm: true,
    app_metadata: { role: "planner" },
  });
  if (error) {
    throw new Error(`creating the planner account: ${error.message}`);
  }
  return run;
}

export interface Person {
  id: string;
  /** "A" or "B", what `readAssignments` calls them. */
  tag: string;
  /** As the grid names them: the last name, then the first. */
  name: string;
}

export interface Draft {
  scheduleId: string;
  shift: { id: string; name: string };
  people: [Person, Person];
}

// Monday 1 March 2027: a week without a holiday.
const START_DATE = "2027-03-01";

let signedIn: ReturnType<typeof serviceClient> | undefined;

// The planner of the run, signed in once and kept: the run has one worker, and Auth allows 30 sign-ins in 5 minutes.
async function plannerClient(): Promise<ReturnType<typeof serviceClient>> {
  if (signedIn) {
    return signedIn;
  }
  const run = await readRun();
  const client = createClient(env().SUPABASE_URL, env().SUPABASE_KEY, STATELESS);
  const { error } = await client.auth.signInWithPassword({ email: run.email, password: run.password });
  if (error) {
    throw new Error(`signing in the planner: ${error.message}`);
  }
  signedIn = client;
  return client;
}

/**
 * A draft of its own for one test: one shift of eight hours, two people on a full FTE and a need of two on Monday, Tuesday
 * and Wednesday. Nobody is assigned, so the generator has something to add and the rules report shortages only (warnings).
 */
export async function createDraft(testName: string): Promise<Draft> {
  const run = await readRun();
  const planner = await plannerClient();
  const prefix = `E2E-${run.id}-${testName}`;

  const shift = dataOf<{ id: string; name: string }>(
    "creating the shift",
    await planner
      .from("shifts")
      .insert({ name: prefix, start_minute: 8 * 60, end_minute: 16 * 60 })
      .select("id, name")
      .single(),
  );

  const person = async (tag: string): Promise<Person> => {
    const employee = { first_name: "E2E", last_name: `${prefix}-${tag}`, fte_numerator: 1, fte_denominator: 1 };
    const { id } = dataOf<{ id: string }>(
      "creating an employee",
      await planner.from("employees").insert(employee).select("id").single(),
    );
    return { id, tag, name: `${employee.last_name} ${employee.first_name}` };
  };
  const people: Draft["people"] = [await person("A"), await person("B")];

  const scheduleId = dataOf<string>(
    "saving the schedule",
    await planner.rpc("save_schedule", {
      p_schedule_id: null,
      p_start_date: START_DATE,
      p_label: prefix,
      p_staffing: [0, 1, 2].map((dayOffset) => ({ shiftId: shift.id, dayOffset, requiredCount: 2 })),
      p_employee_ids: people.map(({ id }) => id),
      p_removal_token: null,
    }),
  );

  return { scheduleId, shift, people };
}

/** One line for each assignment the database holds for the draft, as "<day offset> <tag> <source>", sorted. */
export async function readAssignments({ scheduleId, people }: Draft): Promise<string[]> {
  const stored = dataOf<{ employee_id: string; day_offset: number; source: string }[]>(
    "reading the assignments",
    await serviceClient()
      .from("schedule_assignments")
      .select("employee_id, day_offset, source")
      .eq("schedule_id", scheduleId),
  );
  return stored
    .map((row) => {
      const tag = people.find(({ id }) => id === row.employee_id)?.tag ?? row.employee_id;
      return `${row.day_offset} ${tag} ${row.source}`;
    })
    .sort();
}

export async function readStatus({ scheduleId }: Draft): Promise<string> {
  const schedule = dataOf<{ status: string }>(
    "reading the schedule",
    await serviceClient().from("schedules").select("status").eq("id", scheduleId).single(),
  );
  return schedule.status;
}

const isTestAccount = (email: string | undefined) => /^e2e-[^@]+@example\.com$/.test(email ?? "");
const ACCOUNT_PAGE_SIZE = 1000;

/** Removes what this run and earlier ones left: the rows with the prefix of the tests, then their accounts. */
export async function removeTestData(): Promise<void> {
  const db = serviceClient();
  // The schedules first: their cells and rosters keep a shift or an employee from being removed.
  done("removing the schedules", await db.from("schedules").delete().like("label", "E2E-%"));
  done("removing the employees", await db.from("employees").delete().like("last_name", "E2E-%"));
  done("removing the shifts", await db.from("shifts").delete().like("name", "E2E-%"));

  const ids: string[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: ACCOUNT_PAGE_SIZE });
    if (error) {
      throw new Error(`listing the accounts: ${error.message}`);
    }
    ids.push(...data.users.filter((user) => isTestAccount(user.email)).map((user) => user.id));
    if (data.users.length < ACCOUNT_PAGE_SIZE) {
      break;
    }
  }
  for (const id of ids) {
    const { error } = await db.auth.admin.deleteUser(id);
    if (error) {
      throw new Error(`removing an account: ${error.message}`);
    }
  }
}

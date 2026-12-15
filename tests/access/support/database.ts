import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import type { Role } from "@/types";
import { readLocalSupabaseEnv } from "../../../scripts/local-supabase.mjs";

// The accounts and rows of the access tests, made and removed with the service-role key. The local database is never
// reset (it holds the author's data): every row of these tests starts with "Access-" and every account with "access-",
// prefixes of their own beside those of the smoke test and of the browser tests.

/** The local stack of the run. Throws when a value is missing or the host of the URL is not this machine. */
export const localSupabase = () =>
  readLocalSupabaseEnv(process.env, ["SUPABASE_URL", "SUPABASE_KEY", "SUPABASE_SERVICE_ROLE_KEY"]);

export function serviceClient(local: ReturnType<typeof localSupabase>) {
  return createClient(local.SUPABASE_URL, local.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export type ServiceClient = ReturnType<typeof serviceClient>;

export interface Account {
  id: string;
  email: string;
  password: string;
}

/** A confirmed account `access-<name>@example.com`; without a role it is one the app gives no access. */
export async function createAccount(db: ServiceClient, name: string, role: Role | null): Promise<Account> {
  const email = `access-${name}@example.com`;
  const password = `Access-${randomUUID()}`;
  const { data, error } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    ...(role ? { app_metadata: { role } } : {}),
  });
  if (error) {
    throw new Error(`creating the account ${email}: ${error.message}`);
  }
  return { id: data.user.id, email, password };
}

/** The employee row the account of the employee is linked to, as an invitation leaves it. */
export async function linkEmployee(db: ServiceClient, runId: number, userId: string): Promise<void> {
  const { error } = await db.from("employees").insert({
    first_name: "Access",
    last_name: `Access-${runId}-employee`,
    fte_numerator: 1,
    fte_denominator: 1,
    user_id: userId,
  });
  if (error) {
    throw new Error(`linking the employee account: ${error.message}`);
  }
}

// Every name of the tests is `Access-<runId>-…` and every address `access-<runId>-…`, the run id being `Date.now()` (13
// digits): a row or an account of the author that merely starts with the word is not matched, and not removed.
const NAME_PATTERN = "^Access-[0-9]{13}-";
const isAccessAccount = (email: string | undefined) => /^access-\d{13}-[^@]+@example\.com$/.test(email ?? "");
const ACCOUNT_PAGE_SIZE = 1000;

// The tables whose rows are named, with the column that holds the name, in the order the foreign keys ask for. A schedule
// holds its people and its shifts (on delete restrict), so it goes first and takes its grid, roster, assignments and
// approval with it; the absences of a person go with the person.
const NAMED_ROWS = [
  ["schedules", "label"],
  ["employees", "last_name"],
  ["shifts", "name"],
] as const;

/** Removes what this run and earlier ones left: the rows with the prefix of the tests, then their accounts. */
export async function removeTestData(db: ServiceClient): Promise<void> {
  for (const [table, column] of NAMED_ROWS) {
    const removed = await db.from(table).delete().regexMatch(column, NAME_PATTERN);
    if (removed.error) {
      throw new Error(`removing the ${table}: ${removed.error.message}`);
    }
  }

  const ids: string[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: ACCOUNT_PAGE_SIZE });
    if (error) {
      throw new Error(`listing the accounts: ${error.message}`);
    }
    ids.push(...data.users.filter((user) => isAccessAccount(user.email)).map((user) => user.id));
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

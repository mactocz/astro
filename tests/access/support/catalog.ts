import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// The catalog of the LOCAL database: tests/access/catalog.sql through the Supabase CLI of node_modules, which connects
// with `--local` to the port of supabase/config.toml and takes no key and no URL from the environment.

export type ApiRole = "anon" | "authenticated";

export interface CatalogRelation {
  schema: string;
  name: string;
  kind: string;
  rls: boolean;
  securityInvoker: boolean;
  columns: string[];
  /** By role and privilege: "all" for the whole relation, otherwise the columns. */
  grants: Record<ApiRole, Record<string, "all" | string[]>>;
}

export interface CatalogFunction {
  schema: string;
  /** The name with its identity arguments. */
  signature: string;
  result: string;
  securityDefiner: boolean;
  execute: ApiRole[];
}

export interface CatalogTrigger {
  schema: string;
  relation: string;
  name: string;
  enabled: string;
  definition: string;
}

export interface CatalogPolicy {
  schema: string;
  table: string;
  name: string;
  command: string;
  permissive: boolean;
  roles: string[];
  using: string | null;
  withCheck: string | null;
}

export interface Catalog {
  /** `server_version_num` of the database: 170000 for Postgres 17.0. */
  serverVersion: number;
  /** The schemas the query reads. */
  schemas: string[];
  relations: CatalogRelation[];
  functions: CatalogFunction[];
  triggers: CatalogTrigger[];
  policies: CatalogPolicy[];
  publications: { name: string; allTables: boolean; tables: string[] }[];
  buckets: { id: string; public: boolean }[];
}

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
// The script of the package itself, not `npx`: on Windows Node cannot start a .cmd file without a shell.
const CLI = fileURLToPath(new URL("../../../node_modules/supabase/dist/supabase.js", import.meta.url));
const QUERY = fileURLToPath(new URL("../catalog.sql", import.meta.url));
const TIMEOUT_MS = 90_000;
// The query asks for the privilege MAINTAIN, which Postgres has from version 17 (supabase/config.toml: major_version).
const MIN_SERVER_VERSION = 170000;

/**
 * The rows of the output of `db query --output-format json`: a plain array, or, when the CLI sees that an agent runs it,
 * an object that holds them as `rows`.
 */
function rowsOf(output: string): unknown[] {
  // A line of its own may stand before the JSON or after it (a notice about a newer version).
  const from = output.search(/^[[{]/m);
  const to = Math.max(output.lastIndexOf("]"), output.lastIndexOf("}"));
  if (from === -1 || to < from) {
    throw new Error(`no JSON in the output of supabase db query:\n${output}`);
  }
  const parsed = JSON.parse(output.slice(from, to + 1)) as unknown;
  const rows: unknown = Array.isArray(parsed) ? parsed : (parsed as { rows?: unknown }).rows;
  if (!Array.isArray(rows)) {
    throw new Error(`no rows in the output of supabase db query:\n${output}`);
  }
  return rows;
}

export function readCatalog(): Catalog {
  const run = spawnSync(process.execPath, [CLI, "db", "query", "--local", "--output-format", "json", "--file", QUERY], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: TIMEOUT_MS,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (run.status !== 0) {
    const reason = run.error?.message ?? `exit code ${String(run.status)}`;
    throw new Error(`supabase db query failed (${reason}); is the local stack running?\n${run.stderr}\n${run.stdout}`);
  }
  const row = rowsOf(run.stdout).at(0) as { catalog?: Catalog | null } | undefined;
  if (!row?.catalog) {
    throw new Error(`the catalog query gave no document:\n${run.stdout}`);
  }
  if (row.catalog.serverVersion < MIN_SERVER_VERSION) {
    throw new Error(
      `the catalog test needs Postgres 17 or newer, and the local database reports server_version_num ${String(row.catalog.serverVersion)}: update the local stack (supabase/config.toml: major_version) and start it again`,
    );
  }
  return row.catalog;
}

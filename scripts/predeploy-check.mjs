// `npm run deploy:check`, and the first step of `npm run deploy` (package.json): stops a release when the linked
// project lacks a migration of supabase/migrations/. It only reads: `supabase migration list --linked`. The credential is
// the login of the Supabase CLI on this machine (`supabase login`, or SUPABASE_ACCESS_TOKEN), not the database password.
// Exit code 0: nothing is missing. 1: something is missing. 2: not checked (no login, no network, an output that is not
// understood, an empty folder). The decision itself is evaluateGate in scripts/migration-gate.mjs, covered by
// src/lib/migration-gate.test.ts; this file only starts the CLI and prints.
//
// It always asks the CLI for JSON, because without the flag the output depends on who runs it: a person gets a table, an
// agent gets JSON. A plain `npx wrangler deploy` does not run this check (test-plan.md section 7).

import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { evaluateGate } from "./migration-gate.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// The script of the package itself, not `npx` (as tests/access/support/catalog.ts does): on Windows Node cannot start a
// .cmd file without a shell.
const CLI = fileURLToPath(new URL("../node_modules/supabase/dist/supabase.js", import.meta.url));
const MIGRATIONS = fileURLToPath(new URL("../supabase/migrations", import.meta.url));
const TIMEOUT_MS = 60_000;

/** @type {string[]} */
let fileNames = [];
try {
  fileNames = readdirSync(MIGRATIONS);
} catch {
  // evaluateGate reports an empty folder as "not checked".
}

console.log("Reading the migration history of the linked project (read only: supabase migration list --linked)...");
const run = spawnSync(process.execPath, [CLI, "migration", "list", "--linked", "--output-format", "json"], {
  cwd: ROOT,
  encoding: "utf8",
  // No input: the CLI must never wait for an answer here.
  stdio: ["ignore", "pipe", "pipe"],
  timeout: TIMEOUT_MS,
  maxBuffer: 4 * 1024 * 1024,
});

const { code, lines } = evaluateGate(fileNames, {
  status: run.status,
  // Both are null when the process could not be started; `error` is set then, and evaluateGate looks at it first.
  stdout: run.stdout ?? "",
  stderr: run.stderr ?? "",
  error: run.error?.message,
});
for (const line of lines) {
  if (code === 0) {
    console.log(line);
  } else {
    console.error(line);
  }
}
process.exit(code);

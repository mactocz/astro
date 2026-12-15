// The decision of the migration gate (`npm run deploy:check`, which `npm run deploy` runs before it builds and deploys):
// is every migration of supabase/migrations/ applied on the linked project? Pure functions with no Node imports, so that
// `npm test` covers them (src/lib/migration-gate.test.ts); scripts/predeploy-check.mjs only starts the CLI and prints
// what `evaluateGate` returns.
//
// Limits, all on purpose. The gate compares versions, not contents, so a migration edited after it was applied passes
// (test-plan.md section 7). It never reads a result it does not understand as "nothing is missing": every failure to
// read ends as "not checked" (code 2), never as a pass. That includes a version that is not 14 digits on either side,
// also a version only on the project: the CLI lists a file such as `2026_short.sql` as a row with the version `2026`
// (checked on a local database), so such a file keeps the gate at code 2 for as long as it exists.

const MIGRATION_FILE = /^(\d{14})_.+\.sql$/;
const VERSION = /^\d{14}$/;
const CLI_ERROR = "the CLI reported an error";

/** @typedef {{ ok: true; remote: string[] } | { ok: false; reason: string }} RemoteVersions */
/** @typedef {{ status: number | null; stdout: string; stderr: string; error?: string }} CliRun */

const compareText = (/** @type {string} */ a, /** @type {string} */ b) => (a < b ? -1 : a > b ? 1 : 0);

/** @param {string} reason @returns {{ ok: false; reason: string }} */
const notChecked = (reason) => ({ ok: false, reason });

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

const cut = (/** @type {string} */ text, length = 300) => (text.length > length ? `${text.slice(0, length)}...` : text);

/**
 * The migrations of a folder: the files named `<14 digits>_<name>.sql`, in the order of their versions. Other names
 * (a README, a .gitkeep) are left out here. A file with a shorter numeric prefix is left out here too, but the CLI lists
 * it as a row, and that row makes the output "not checked" (see parseRemoteVersions).
 * @param {readonly string[]} fileNames
 * @returns {{ version: string; fileName: string }[]}
 */
export function localMigrations(fileNames) {
  /** @type {{ version: string; fileName: string }[]} */
  const found = [];
  for (const fileName of fileNames) {
    const match = MIGRATION_FILE.exec(fileName);
    if (match) {
      found.push({ version: match[1], fileName });
    }
  }
  return found.sort((a, b) => compareText(a.version, b.version) || compareText(a.fileName, b.fileName));
}

/**
 * The versions of the migrations of a folder, each once, in order.
 * @param {readonly string[]} fileNames
 * @returns {string[]}
 */
export function localVersions(fileNames) {
  return [...new Set(localMigrations(fileNames).map((migration) => migration.version))];
}

/** @param {unknown} error the `error` of the document the CLI prints when it fails */
function describeError(error) {
  if (isRecord(error) && typeof error.code === "string" && typeof error.message === "string") {
    return cut(`${error.code}: ${error.message}`);
  }
  return "no details";
}

/**
 * The versions applied on the linked project, read from what `supabase migration list --linked --output-format json`
 * printed. One row for each version, with both sides in it; a side that is missing is an empty string (a version only
 * on the project has `"local": ""`). Anything else, an error document of the CLI included, is "not checked".
 * @param {string} output
 * @returns {RemoteVersions}
 */
export function parseRemoteVersions(output) {
  const text = typeof output === "string" ? output.trim() : "";
  // The CLI may print a line of its own before or after the document (progress, a notice about a newer version).
  const start = text.search(/^\{/m);
  const end = text.lastIndexOf("}");
  if (start === -1 || end < start) {
    return notChecked("the CLI printed no JSON document");
  }
  /** @type {unknown} */
  let document;
  try {
    document = JSON.parse(text.slice(start, end + 1));
  } catch {
    return notChecked("the CLI output is not valid JSON");
  }
  if (!isRecord(document)) {
    return notChecked("the CLI output is not a JSON object");
  }
  // The error document of the CLI has a `_tag` and an `error`; a list that comes with either is not the document that was
  // expected, whatever the case of the tag or the exit code of the CLI.
  if ("_tag" in document || "error" in document) {
    return notChecked(`${CLI_ERROR} (${describeError(document.error)})`);
  }
  if (!Array.isArray(document.migrations)) {
    return notChecked('the CLI output has no "migrations" list');
  }
  const remote = new Set();
  for (const row of document.migrations) {
    if (!isRecord(row) || typeof row.local !== "string" || typeof row.remote !== "string") {
      return notChecked("a row of the CLI output has no local or no remote version");
    }
    for (const version of [row.local, row.remote]) {
      if (version !== "" && !VERSION.test(version)) {
        return notChecked(`a row of the CLI output has a version that is not 14 digits (${cut(version, 40)})`);
      }
    }
    if (row.local === "" && row.remote === "") {
      return notChecked("a row of the CLI output has neither a local nor a remote version");
    }
    if (row.remote !== "") {
      remote.add(row.remote);
    }
  }
  return { ok: true, remote: [...remote].sort(compareText) };
}

/**
 * What the CLI did, as versions or as the reason it could not be read. Exit code 0 is necessary but not enough: the
 * output still has to be the document that was expected.
 * @param {CliRun} run
 * @returns {RemoteVersions}
 */
export function interpretCliResult(run) {
  if (run.error) {
    return notChecked(`the CLI could not be run (${cut(run.error)})`);
  }
  if (run.status !== 0) {
    // The reason, best first: the error document of the CLI, else the first line it printed to stderr, else what is
    // wrong with its stdout.
    const parsed = parseRemoteVersions(run.stdout);
    const documented = !parsed.ok && parsed.reason.startsWith(CLI_ERROR) ? parsed.reason : "";
    const firstLine = (run.stderr ?? "").split(/\r?\n/).find((line) => line.trim() !== "") ?? "";
    const detail = documented || cut(firstLine.trim()) || (!parsed.ok ? parsed.reason : "");
    const how = run.status === null ? "was stopped before it finished" : `exited with code ${run.status}`;
    return notChecked(`the CLI ${how}${detail ? ` (${detail})` : ""}`);
  }
  return parseRemoteVersions(run.stdout);
}

/**
 * The versions that only one side has. Both lists are in the order of the versions, whatever the order of the input.
 * @param {readonly string[]} local
 * @param {readonly string[]} remote
 * @returns {{ missing: string[]; remoteOnly: string[] }}
 */
export function compareMigrations(local, remote) {
  const localSet = new Set(local);
  const remoteSet = new Set(remote);
  return {
    missing: [...localSet].filter((version) => !remoteSet.has(version)).sort(compareText),
    remoteOnly: [...remoteSet].filter((version) => !localSet.has(version)).sort(compareText),
  };
}

/**
 * The whole decision of the gate. Code 0: every local migration is applied (a version only on the project is a warning,
 * as after a rollback of the code). Code 1: some are not. Code 2: not checked.
 * @param {readonly string[]} fileNames the names in supabase/migrations/
 * @param {CliRun} run
 * @returns {{ code: 0 | 1 | 2; lines: string[] }}
 */
export function evaluateGate(fileNames, run) {
  const migrations = localMigrations(fileNames);
  if (migrations.length === 0) {
    return {
      code: 2,
      lines: ["not checked: no migration files were found in supabase/migrations/ (wrong directory?)"],
    };
  }
  const remote = interpretCliResult(run);
  if (!remote.ok) {
    return {
      code: 2,
      lines: [
        `not checked: ${remote.reason}`,
        "Nothing was read from the linked project, so nothing is known about its migrations. Fix that and run the check again.",
      ],
    };
  }
  const local = localVersions(fileNames);
  const { missing, remoteOnly } = compareMigrations(local, remote.remote);
  /** @type {string[]} */
  const lines = [];
  if (missing.length > 0) {
    lines.push(`FAIL: ${missing.length} of ${local.length} local migrations are not applied on the linked project:`);
    for (const version of missing) {
      const names = migrations
        .filter((migration) => migration.version === version)
        .map((migration) => migration.fileName);
      lines.push(`  ${version}  ${names.join(", ")}`);
    }
  } else {
    lines.push(`OK: all ${local.length} local migrations are applied on the linked project.`);
  }
  if (remoteOnly.length > 0) {
    lines.push(
      `WARNING: ${remoteOnly.length} version(s) on the linked project are not in supabase/migrations/: ${remoteOnly.join(", ")}. ` +
        "Expected after a rollback of the code or when deploying from a stale checkout; check which of the two it is.",
    );
  }
  if (missing.length > 0) {
    lines.push("Apply them with `npx supabase db push` before the code that needs them is deployed.");
    return { code: 1, lines };
  }
  return { code: 0, lines };
}

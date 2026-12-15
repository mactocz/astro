import { describe, expect, it } from "vitest";
import {
  compareMigrations,
  evaluateGate,
  interpretCliResult,
  localMigrations,
  localVersions,
  parseRemoteVersions,
} from "../../scripts/migration-gate.mjs";
import { expectDeterministic, seededShuffle } from "@/lib/testing/determinism";

// The migration gate (stage 4 of the test plan, risk #5): a release stops when the linked project lacks a migration of
// supabase/migrations/. What counts as "missing" is the rule of the plan: a version of the local folder that the history
// of the project does not hold. A version only on the project is a warning, and a result the gate cannot read is "not
// checked", never a pass. The expected values come from that rule and from the real output of the CLI recorded in
// context/archive/2026-12-15-testing-quality-gates/spike.md, not from what the code returns. The all-applied document is the real
// output of `--linked`; the rows of a version missing on one side (`"remote": ""`, `"local": ""`) were recorded from
// `migration list --local` (spike.md, "Uzupełnienie lokalne"), because production had nothing pending to record them from.

/** The folder as it was on 2026-12-15, when production held all of it. */
const FILE_NAMES = [
  "20261020131134_role_helpers.sql",
  "20261028085831_employees.sql",
  "20261102071038_shifts.sql",
  "20261106120157_schedules.sql",
  "20261123100833_employee_accounts.sql",
  "20261123194030_employee_account_activation.sql",
  "20261124152716_schedule_assignments.sql",
  "20261125120000_schedule_summaries.sql",
  "20261126204500_absences.sql",
  "20261127084657_schedule_approval.sql",
  "20261127130000_employee_account_email_lock.sql",
  "20261128120000_my_schedule.sql",
  "20261129120000_schedule_versions.sql",
  "20261130120000_employee_absences.sql",
  "20261201120000_vacation_requests.sql",
  "20261202120000_vacation_decisions.sql",
  "20261207120000_save_schedule_removal_token.sql",
];
const VERSIONS = FILE_NAMES.map((name) => name.slice(0, 14));
const NEWEST = VERSIONS[16];

/** `supabase migration list --linked --output-format json` of production on 2026-12-15 (spike.md, section 2). */
const PRODUCTION_OUTPUT =
  '{"migrations":[{"local":"20261020131134","remote":"20261020131134","time":"2026-10-20 13:11:34"},{"local":"20261028085831","remote":"20261028085831","time":"2026-10-28 08:58:31"},{"local":"20261102071038","remote":"20261102071038","time":"2026-11-02 07:10:38"},{"local":"20261106120157","remote":"20261106120157","time":"2026-11-06 12:01:57"},{"local":"20261123100833","remote":"20261123100833","time":"2026-11-23 10:08:33"},{"local":"20261123194030","remote":"20261123194030","time":"2026-11-23 19:40:30"},{"local":"20261124152716","remote":"20261124152716","time":"2026-11-24 15:27:16"},{"local":"20261125120000","remote":"20261125120000","time":"2026-11-25 12:00:00"},{"local":"20261126204500","remote":"20261126204500","time":"2026-11-26 20:45:00"},{"local":"20261127084657","remote":"20261127084657","time":"2026-11-27 08:46:57"},{"local":"20261127130000","remote":"20261127130000","time":"2026-11-27 13:00:00"},{"local":"20261128120000","remote":"20261128120000","time":"2026-11-28 12:00:00"},{"local":"20261129120000","remote":"20261129120000","time":"2026-11-29 12:00:00"},{"local":"20261130120000","remote":"20261130120000","time":"2026-11-30 12:00:00"},{"local":"20261201120000","remote":"20261201120000","time":"2026-12-01 12:00:00"},{"local":"20261202120000","remote":"20261202120000","time":"2026-12-02 12:00:00"},{"local":"20261207120000","remote":"20261207120000","time":"2026-12-07 12:00:00"}],"message":"Migrations listed"}';

/** What the CLI printed to the other stream while it worked. */
const PROGRESS = "Initialising login role...\nConnecting to remote database...\n";
const NOTICE = "A new version of Supabase CLI is available: v3.6.0 (currently installed v2.117.0)\n";

/** The shape of a row of the real output: a side that is missing is an empty string. */
const row = (local: string, remote: string) => ({ local, remote, time: "2026-12-15 00:00:00" });
const listing = (rows: object[]) => JSON.stringify({ migrations: rows, message: "Migrations listed" });
const bothSides = (versions: string[]) => versions.map((version) => row(version, version));
const succeeded = (stdout: string) => ({ status: 0, stdout, stderr: PROGRESS });

/** The error document the CLI printed for an invalid token (spike.md, section 3). */
const REJECTED_LOGIN =
  '{"_tag":"Error","error":{"code":"LegacyDbConfigLoginRoleStatusError","message":"unexpected login role status 401: {\\"message\\":\\"Invalid access token\\"}"}}';

describe("localMigrations and localVersions", () => {
  it("take the files named <14 digits>_<name>.sql, in the order of the versions", () => {
    const names = [...FILE_NAMES].reverse();
    expect(localVersions(names)).toStrictEqual(VERSIONS);
    expect(localMigrations(names).map((migration) => migration.fileName)).toStrictEqual(FILE_NAMES);
  });

  it("leave out what is not a migration", () => {
    const strays = [
      "README.md",
      ".gitkeep",
      "2026_short.sql",
      "20261020131134.sql",
      "20261020131134_no_extension",
      "x20261020131134_a.sql",
    ];
    expect(localVersions([...FILE_NAMES, ...strays])).toStrictEqual(VERSIONS);
  });

  it("count a version held by two files once, and name both", () => {
    const names = ["20261020131134_a.sql", "20261020131134_b.sql"];
    expect(localVersions(names)).toStrictEqual(["20261020131134"]);
    expect(localMigrations(names).map((migration) => migration.fileName)).toStrictEqual(names);
  });
});

describe("parseRemoteVersions", () => {
  it("reads the versions of the real production output", () => {
    expect(parseRemoteVersions(PRODUCTION_OUTPUT)).toStrictEqual({ ok: true, remote: VERSIONS });
  });

  it("ignores the lines the CLI prints around the document", () => {
    expect(parseRemoteVersions(`${PROGRESS}${PRODUCTION_OUTPUT}\n${NOTICE}`)).toStrictEqual({
      ok: true,
      remote: VERSIONS,
    });
  });

  it("takes a side that is an empty string for a side that is missing", () => {
    const output = listing([
      row("20261020131134", "20261020131134"),
      row("20261215000000", ""),
      row("", "20261202120000"),
    ]);
    expect(parseRemoteVersions(output)).toStrictEqual({ ok: true, remote: ["20261020131134", "20261202120000"] });
  });

  it("reads an empty history as no versions, not as a failure", () => {
    expect(parseRemoteVersions(listing([]))).toStrictEqual({ ok: true, remote: [] });
  });

  it("gives the same versions whatever the order of the rows", () => {
    const rows = bothSides(VERSIONS);
    expectDeterministic((input: object[]) => parseRemoteVersions(listing(input)), rows, {
      variants: [seededShuffle(rows, 11), [...rows].reverse()],
    });
  });

  it.each([
    ["nothing", ""],
    ["whitespace", " \n "],
    ["a sentence", "Cannot connect to the remote database"],
    [
      "the text table a person gets",
      "   Local            | Remote           | Time (UTC)\n   `20261020131134` | `20261020131134` | `2026-10-20 13:11:34`",
    ],
    ["a JSON array", "[]"],
    ["a document that is cut off", PRODUCTION_OUTPUT.slice(0, 200)],
    ["an empty object", "{}"],
    ["a migrations value that is no list", '{"migrations":"none"}'],
    ["a row without the remote side", '{"migrations":[{"local":"20261020131134"}]}'],
    ["a row with a null remote side", '{"migrations":[{"local":"20261020131134","remote":null}]}'],
    ["a row that is no object", '{"migrations":["20261020131134"]}'],
    ["a version of 8 digits", listing([row("20261020", "20261020")])],
    ["a version with letters", listing([row("2026102013113x", "2026102013113x")])],
    ["a row with neither side", listing([row("", "")])],
  ])("is not checked for %s", (_name, output) => {
    expect(parseRemoteVersions(output)).toMatchObject({ ok: false });
  });

  it("names the error document of the CLI", () => {
    const parsed = parseRemoteVersions(REJECTED_LOGIN);
    expect(parsed.ok).toBe(false);
    expect(parsed).toMatchObject({ reason: expect.stringContaining("LegacyDbConfigLoginRoleStatusError") as unknown });
  });

  it("is not checked for an error document even when it carries a list", () => {
    const output = JSON.stringify({
      _tag: "Error",
      error: { code: "X", message: "y" },
      migrations: bothSides(VERSIONS),
    });
    expect(parseRemoteVersions(output)).toMatchObject({ ok: false });
  });
});

describe("interpretCliResult", () => {
  it("reads the output of a run that ended with code 0", () => {
    expect(interpretCliResult(succeeded(PRODUCTION_OUTPUT))).toStrictEqual({ ok: true, remote: VERSIONS });
  });

  it("is not checked for a run that ended with another code, even when it printed a list", () => {
    const run = { status: 1, stdout: PRODUCTION_OUTPUT, stderr: PROGRESS };
    expect(interpretCliResult(run)).toMatchObject({ ok: false });
  });

  it("is not checked for a run that was stopped, and for a CLI that could not be started", () => {
    expect(
      interpretCliResult({ status: null, stdout: "", stderr: "", error: "spawnSync node ETIMEDOUT" }),
    ).toMatchObject({
      ok: false,
      reason: expect.stringContaining("ETIMEDOUT") as unknown,
    });
    expect(interpretCliResult({ status: null, stdout: PRODUCTION_OUTPUT, stderr: "" })).toMatchObject({ ok: false });
  });

  it("gives the reason of the CLI: the error document, or else the first line of its message", () => {
    expect(interpretCliResult({ status: 1, stdout: REJECTED_LOGIN, stderr: PROGRESS })).toMatchObject({
      reason: expect.stringContaining("401") as unknown,
    });
    expect(
      interpretCliResult({
        status: 1,
        stdout: "",
        stderr: "\n  Cannot find project ref. Have you run supabase link?\n",
      }),
    ).toMatchObject({
      reason: expect.stringContaining("Cannot find project ref") as unknown,
    });
  });
});

describe("compareMigrations", () => {
  it("finds nothing when both sides hold the same versions", () => {
    expect(compareMigrations(VERSIONS, VERSIONS)).toStrictEqual({ missing: [], remoteOnly: [] });
  });

  it("finds a local version the project does not hold", () => {
    expect(compareMigrations(VERSIONS, VERSIONS.slice(0, 16))).toStrictEqual({ missing: [NEWEST], remoteOnly: [] });
  });

  it("finds a version only on the project", () => {
    expect(compareMigrations(VERSIONS.slice(0, 16), VERSIONS)).toStrictEqual({ missing: [], remoteOnly: [NEWEST] });
  });

  it("finds everything missing when the project holds no history", () => {
    expect(compareMigrations(VERSIONS, [])).toStrictEqual({ missing: VERSIONS, remoteOnly: [] });
  });

  it("gives its lists in the order of the versions, whatever the order of the input", () => {
    const local = VERSIONS.slice(0, 15);
    const remote = VERSIONS.slice(5);
    expectDeterministic(
      ({ l, r }: { l: string[]; r: string[] }) => compareMigrations(l, r),
      { l: local, r: remote },
      {
        variants: [
          { l: seededShuffle(local, 3), r: seededShuffle(remote, 5) },
          { l: [...local].reverse(), r: [...remote].reverse() },
        ],
      },
    );
    expect(compareMigrations(local, remote)).toStrictEqual({
      missing: VERSIONS.slice(0, 5),
      remoteOnly: VERSIONS.slice(15),
    });
  });
});

describe("evaluateGate", () => {
  const text = (lines: string[]) => lines.join("\n");

  it("passes on the real production output: all 17 migrations are applied", () => {
    const { code, lines } = evaluateGate(FILE_NAMES, succeeded(PRODUCTION_OUTPUT));
    expect(code).toBe(0);
    expect(lines).toStrictEqual(["OK: all 17 local migrations are applied on the linked project."]);
  });

  it("stops the release when the newest migration is not on the project, and names its file", () => {
    const stdout = listing([...bothSides(VERSIONS.slice(0, 16)), row(NEWEST, "")]);
    const { code, lines } = evaluateGate(FILE_NAMES, succeeded(stdout));
    expect(code).toBe(1);
    expect(lines[0]).toBe("FAIL: 1 of 17 local migrations are not applied on the linked project:");
    expect(lines[1]).toBe(`  ${NEWEST}  20261207120000_save_schedule_removal_token.sql`);
    expect(text(lines)).toContain("npx supabase db push");
  });

  it("stops the release when a migration in the middle is not on the project, and when the project holds no history", () => {
    const middle = VERSIONS.filter((version) => version !== VERSIONS[8]);
    const gap = evaluateGate(FILE_NAMES, succeeded(listing(bothSides(middle))));
    expect(gap.code).toBe(1);
    expect(gap.lines[0]).toBe("FAIL: 1 of 17 local migrations are not applied on the linked project:");
    expect(gap.lines[1]).toBe(`  ${VERSIONS[8]}  20261126204500_absences.sql`);

    const empty = evaluateGate(FILE_NAMES, succeeded(listing([])));
    expect(empty.code).toBe(1);
    expect(empty.lines[0]).toBe("FAIL: 17 of 17 local migrations are not applied on the linked project:");
  });

  it("passes with a warning when the project holds a version the folder lacks", () => {
    const stdout = listing([...bothSides(VERSIONS), row("", "20261215000000")]);
    const { code, lines } = evaluateGate(FILE_NAMES, succeeded(stdout));
    expect(code).toBe(0);
    expect(lines[0]).toBe("OK: all 17 local migrations are applied on the linked project.");
    expect(lines[1]).toContain(
      "WARNING: 1 version(s) on the linked project are not in supabase/migrations/: 20261215000000",
    );
  });

  it("stops the release for a missing migration even when the project also holds a version the folder lacks", () => {
    const stdout = listing([...bothSides(VERSIONS.slice(0, 16)), row(NEWEST, ""), row("", "20261215000000")]);
    const { code, lines } = evaluateGate(FILE_NAMES, succeeded(stdout));
    expect(code).toBe(1);
    expect(text(lines)).toContain(`  ${NEWEST}  20261207120000_save_schedule_removal_token.sql`);
    expect(text(lines)).toContain("WARNING: 1 version(s) on the linked project");
  });

  it("is not checked when the CLI reports an error, whatever else it printed", () => {
    for (const run of [
      { status: 1, stdout: REJECTED_LOGIN, stderr: PROGRESS },
      { status: 0, stdout: REJECTED_LOGIN, stderr: PROGRESS },
    ]) {
      const { code, lines } = evaluateGate(FILE_NAMES, run);
      expect(code).toBe(2);
      expect(lines[0]).toContain("not checked");
      expect(lines[0]).toContain("LegacyDbConfigLoginRoleStatusError");
    }
  });

  it("is not checked when the CLI timed out, ended with another code, or printed something that is not the list", () => {
    const runs = [
      { status: null, stdout: "", stderr: "", error: "spawnSync node ETIMEDOUT" },
      { status: 1, stdout: PRODUCTION_OUTPUT, stderr: "" },
      { status: 0, stdout: "", stderr: PROGRESS },
      { status: 0, stdout: "Migrations listed", stderr: "" },
      { status: 0, stdout: PRODUCTION_OUTPUT.slice(0, 300), stderr: "" },
    ];
    for (const run of runs) {
      expect(evaluateGate(FILE_NAMES, run).code).toBe(2);
    }
  });

  it("is not checked when the folder holds no migration, even if the project lists some", () => {
    for (const names of [[], ["README.md", ".gitkeep"]]) {
      const { code, lines } = evaluateGate(names, succeeded(PRODUCTION_OUTPUT));
      expect(code).toBe(2);
      expect(lines[0]).toContain("no migration files");
    }
  });

  it("ignores files that are not migrations", () => {
    const { code, lines } = evaluateGate([...FILE_NAMES, "README.md", ".gitkeep"], succeeded(PRODUCTION_OUTPUT));
    expect(code).toBe(0);
    expect(lines).toStrictEqual(["OK: all 17 local migrations are applied on the linked project."]);
  });

  it("gives the same verdict whatever the order of the files and of the rows", () => {
    const stdout = listing([...bothSides(VERSIONS.slice(0, 16)), row(NEWEST, "")]);
    const input = { names: FILE_NAMES, stdout };
    const variantRows = seededShuffle([...bothSides(VERSIONS.slice(0, 16)), row(NEWEST, "")], 21);
    const result = expectDeterministic(
      ({ names, stdout: out }: typeof input) => evaluateGate(names, succeeded(out)),
      input,
      {
        variants: [
          { names: seededShuffle(FILE_NAMES, 9), stdout },
          { names: [...FILE_NAMES].reverse(), stdout: listing(variantRows) },
        ],
      },
    );
    expect(result.code).toBe(1);
  });
});

// Edges the implementation review found by probing the gate (F4 and F6): everything the rule does not know is "not
// checked", also when the CLI exited with 0, and a bad version is noticed on either side of a row.
describe("edges of the rule", () => {
  const applied = bothSides(VERSIONS);

  it.each([
    ["an `error` key beside the list", { error: { code: "X", message: "boom" }, migrations: applied }],
    ["a _tag of another case", { _tag: "error", migrations: applied }],
    ["a _tag that is not an error", { _tag: "Ok", migrations: applied }],
  ])("is not checked for a document with %s, even when the CLI exited with 0", (_name, document) => {
    expect(evaluateGate(FILE_NAMES, succeeded(JSON.stringify(document))).code).toBe(2);
  });

  it("is not checked, and does not throw, when the CLI left no stderr", () => {
    const run = { status: 1, stdout: "", stderr: undefined as unknown as string };
    expect(evaluateGate(FILE_NAMES, run).code).toBe(2);
  });

  it("notices a bad version on the local side of a row whose remote side is empty", () => {
    // The remote side is empty, so only the check of the local side can notice it.
    expect(parseRemoteVersions(listing([row("2026102x", "")]))).toMatchObject({ ok: false });
    expect(evaluateGate(FILE_NAMES, succeeded(listing([...applied, row("2026", "")]))).code).toBe(2);
  });

  it("is not checked for a version of the project that is not 14 digits, although it is only on the project", () => {
    expect(evaluateGate(FILE_NAMES, succeeded(listing([...applied, row("", "0001")]))).code).toBe(2);
  });

  it("is not checked for a file with a short numeric prefix: the CLI lists it as a row (seen on 2026-12-15)", () => {
    // `migration list --local` printed {"local":"2026","remote":"","time":"2026"} for a file named 2026_short.sql.
    const names = [...FILE_NAMES, "2026_short.sql"];
    const stdout = listing([...applied, { local: "2026", remote: "", time: "2026" }]);
    expect(evaluateGate(names, succeeded(stdout)).code).toBe(2);
  });
});

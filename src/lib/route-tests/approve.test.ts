import type { APIContext } from "astro";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApprovalRequest } from "@/lib/services/approval";
import { fakeSupabase, type ReadFault, type SentRequest } from "@/lib/testing/fake-supabase";
import { ANNA, PIOTR, SCHEDULE_ID, buildRouteFixture, type Scenario, type Work } from "@/lib/testing/route-fixtures";
import { POST } from "@/pages/api/schedules/[id]/approve";
import type { Violation, ViolationRule, ViolationSeverity } from "@/types";

// The route is the only thing between a critical violation and an approved schedule: the database does not count the rules.
// So the verdicts here are those of the PRD (US-01) and of work-time-rules.md, and every refusal is checked for no write.

const APPROVED_AT = "2026-11-01T09:00:00+00:00";
const APPROVE_CALL = "POST /rest/v1/rpc/approve_schedule";

/** The same hours on each of the days (0 is Monday). */
const shiftsOn = (days: readonly number[], start: string, end: string): Work[] =>
  days.map((day) => ({ day, start, end }));

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const MONDAY_ONLY = shiftsOn([0], "08:00", "16:00");
const MONDAY_LEAVE = { type: "vacation", startDate: "2026-11-02", endDate: "2026-11-02" } as const;

/** A draft with nothing to report: one 8 h shift, the cell fully staffed. */
const CLEAN: Scenario = { work: MONDAY_ONLY };

interface RuleScenario {
  severity: ViolationSeverity;
  /** Every finding the refusal lists: those of this severity only, in the order of the rules. */
  rules: ViolationRule[];
  scenario: Scenario;
}

// A scenario for every rule, so that a rule added to `ViolationRule` does not type-check without one.
const SCENARIOS: Record<ViolationRule, RuleScenario> = {
  // D8: 4 h between two shifts of one day, though the day holds no more than 8 h of work.
  daily_rest: {
    severity: "critical",
    rules: ["daily_rest"],
    scenario: { work: [...shiftsOn([0], "06:00", "10:00"), ...shiftsOn([0], "14:00", "18:00")] },
  },
  // 12 h in one day, over the 8 h of art. 129.
  daily_hours: {
    severity: "critical",
    rules: ["daily_hours"],
    scenario: { work: shiftsOn([0], "08:00", "20:00") },
  },
  // 49 h in the week; seven days in a row also leave no weekly rest.
  weekly_hours: {
    severity: "critical",
    rules: ["weekly_hours", "weekly_rest"],
    scenario: { work: shiftsOn(EVERY_DAY, "08:00", "15:00") },
  },
  // 42 h, within the 48 h, but never more than 18 h off.
  weekly_rest: {
    severity: "critical",
    rules: ["weekly_rest"],
    scenario: { work: shiftsOn(EVERY_DAY, "08:00", "14:00") },
  },
  absence: {
    severity: "critical",
    rules: ["absence"],
    scenario: { work: MONDAY_ONLY, absences: [{ ...MONDAY_LEAVE, status: "approved" }] },
  },
  // 48 h: the limit of a week itself, and 8 h over the norm of a full-time employee.
  weekly_norm: {
    severity: "warning",
    rules: ["weekly_norm"],
    scenario: { work: shiftsOn([0, 1, 2, 3, 4, 5], "08:00", "16:00") },
  },
  understaffed: {
    severity: "warning",
    rules: ["understaffed"],
    scenario: { work: MONDAY_ONLY, required: 2 },
  },
  absence_requested: {
    severity: "warning",
    rules: ["absence_requested"],
    scenario: { work: MONDAY_ONLY, absences: [{ ...MONDAY_LEAVE, status: "requested" }] },
  },
};

const casesOf = (severity: ViolationSeverity) =>
  Object.entries(SCENARIOS)
    .filter(([, scenario]) => scenario.severity === severity)
    .map(([rule, { rules, scenario }]) => ({ rule, rules, scenario }));

interface Answer {
  approvedAt?: string;
  error?: string;
  violations?: Violation[];
}

/** A draft of the scenario in a fake database, and `approve`, which sends what its page would, with `changes` to it. */
async function draft(scenario: Scenario, faults: Partial<Record<string, ReadFault>> = {}) {
  const { tables, shown } = await buildRouteFixture(scenario);
  const database = fakeSupabase({ tables, functions: { approve_schedule: APPROVED_AT }, faults });
  const approve = async (changes: Partial<ApprovalRequest> = {}) => {
    const request = new Request(`http://localhost/api/schedules/${SCHEDULE_ID}/approve`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirmedKeys: [], ...shown, ...changes }),
    });
    const context = { request, locals: { supabase: database.client }, params: { id: SCHEDULE_ID } };
    const response = await POST(context as unknown as APIContext);
    return { status: response.status, body: (await response.json()) as Answer };
  };
  return { ...database, approve };
}

const listed = ({ violations = [] }: Answer): string[] => violations.map(({ severity, rule }) => `${severity} ${rule}`);
const keysOf = ({ violations = [] }: Answer): string[] => violations.map(({ key }) => key);
const calls = (requests: readonly SentRequest[]): string[] => requests.map(({ method, path }) => `${method} ${path}`);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/schedules/[id]/approve", () => {
  it("approves a draft with nothing to report through one call of approve_schedule", async () => {
    const { approve, sentWrites } = await draft(CLEAN);

    await expect(approve()).resolves.toStrictEqual({ status: 200, body: { approvedAt: APPROVED_AT } });
    expect(calls(sentWrites())).toStrictEqual([APPROVE_CALL]);
  });

  it.each(casesOf("critical"))(
    "refuses a draft that breaks $rule, also with its keys confirmed",
    async ({ rules, scenario }) => {
      const { approve, sentWrites } = await draft(scenario);

      const refused = await approve();

      expect(refused.status).toBe(409);
      expect(refused.body.error).toBe("critical_violations");
      expect(listed(refused.body)).toStrictEqual(rules.map((rule) => `critical ${rule}`));
      await expect(approve({ confirmedKeys: keysOf(refused.body) })).resolves.toStrictEqual(refused);
      expect(sentWrites()).toStrictEqual([]);
    },
  );

  it.each(casesOf("warning"))(
    "asks to confirm $rule and approves once it is confirmed",
    async ({ rules, scenario }) => {
      const { approve, sentWrites } = await draft(scenario);

      const asked = await approve();

      expect(asked.status).toBe(409);
      expect(asked.body.error).toBe("confirmation_required");
      expect(listed(asked.body)).toStrictEqual(rules.map((rule) => `warning ${rule}`));
      expect(sentWrites()).toStrictEqual([]);

      await expect(approve({ confirmedKeys: keysOf(asked.body) })).resolves.toStrictEqual({
        status: 200,
        body: { approvedAt: APPROVED_AT },
      });
      expect(calls(sentWrites())).toStrictEqual([APPROVE_CALL]);
    },
  );

  it("records the confirmed warning and the norm lowered by leave on a day without a shift (D7)", async () => {
    const leave = { type: "vacation", status: "approved", startDate: "2026-11-03", endDate: "2026-11-03" } as const;
    // 40 h on Monday and from Wednesday to Saturday, with leave on Tuesday: the norm is 32 h.
    const { approve, sentWrites } = await draft({
      work: shiftsOn([0, 2, 3, 4, 5], "08:00", "16:00"),
      absences: [leave],
    });
    const key = `weekly_norm|${ANNA}|`;

    const asked = await approve();
    expect(asked.body.violations).toStrictEqual([
      expect.objectContaining({ key, severity: "warning", rule: "weekly_norm", actual: 2400, limit: 1920 }),
    ]);

    await expect(approve({ confirmedKeys: [key] })).resolves.toMatchObject({ status: 200 });
    expect(sentWrites().map(({ body }) => body)).toStrictEqual([
      {
        p_schedule_id: SCHEDULE_ID,
        p_inputs: expect.objectContaining({ absences: [{ employeeId: ANNA, ...leave }] }) as unknown,
        p_violations: asked.body.violations,
        p_confirmed_keys: [key],
        p_workload: [
          { employeeId: ANNA, workedMinutes: 2400, normMinutes: 1920 },
          { employeeId: PIOTR, workedMinutes: 0, normMinutes: 2400 },
        ],
      },
    ]);
  });

  it("lets a rejected absence change nothing", async () => {
    const { approve, sentWrites } = await draft({
      work: MONDAY_ONLY,
      absences: [{ ...MONDAY_LEAVE, status: "rejected" }],
    });

    await expect(approve()).resolves.toStrictEqual({ status: 200, body: { approvedAt: APPROVED_AT } });
    expect(sentWrites().map(({ body }) => body)).toStrictEqual([
      expect.objectContaining({
        p_violations: [],
        p_workload: [
          { employeeId: ANNA, workedMinutes: 480, normMinutes: 2400 },
          { employeeId: PIOTR, workedMinutes: 0, normMinutes: 2400 },
        ],
      }),
    ]);
  });

  it("approves nothing when the rules cannot be counted", async () => {
    const { approve, sentWrites } = await draft({ ...CLEAN, fte: { numerator: 0, denominator: 1 } });

    await expect(approve()).resolves.toStrictEqual({ status: 503, body: { error: "rules_unavailable" } });
    expect(sentWrites()).toStrictEqual([]);
  });

  it.each([
    { page: "another fingerprint of the data", changes: { basis: "0".repeat(64) } },
    { page: "other assignments on the screen", changes: { assignments: [] } },
  ])("refuses an out-of-date page with $page", async ({ changes }) => {
    const { approve, sentWrites } = await draft(CLEAN);

    await expect(approve(changes)).resolves.toStrictEqual({ status: 409, body: { error: "schedule_changed" } });
    expect(sentWrites()).toStrictEqual([]);
  });
});

describe("POST /api/schedules/[id]/approve with a broken read", () => {
  // What the log of a failed read calls it.
  const SCOPES = {
    schedules: "schedules",
    shifts: "shifts",
    employees: "employees",
    schedule_assignments: "assignments",
    absences: "absences",
  } as const;
  // How the log says why the read failed, after the name of the read.
  const CAUSES: Record<ReadFault, string> = {
    error: String.raw`\.$`,
    cut: String.raw`: the answer has \d+ of \d+ rows\.$`,
    no_count: ": the database gave no exact count",
  };

  const brokenReads: { table: keyof typeof SCOPES; fault: ReadFault }[] = [
    // The read of the schedule asks for no count (an open gap, H3), so only its failure can be told apart.
    { table: "schedules", fault: "error" },
    ...(["shifts", "employees", "schedule_assignments", "absences"] as const).flatMap((table) =>
      (["error", "cut", "no_count"] as const).map((fault) => ({ table, fault })),
    ),
  ];

  // The draft is the one that is approved when its reads are whole, and the rows of a cut answer are all there: only the
  // failed read stands between the request and an approval.
  it.each(brokenReads)("approves nothing when the read of $table gives $fault", async ({ table, fault }) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { approve, requests, sentWrites } = await draft(CLEAN, { [table]: fault });

    await expect(approve()).resolves.toStrictEqual({ status: 500, body: { error: "failed" } });
    expect(calls(requests)).toContain(`GET /rest/v1/${table}`);
    expect(sentWrites()).toStrictEqual([]);
    const cause = String.raw`^approvals approve failed: Reading ${SCOPES[table]} failed \(\w+\)${CAUSES[fault]}`;
    expect(log).toHaveBeenLastCalledWith(expect.stringMatching(new RegExp(cause)));
  });
});

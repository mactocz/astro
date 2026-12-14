import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getApproval, getApprovalShifts } from "@/lib/approvals";
import { callsOf, fakeSupabase, type ReadFault } from "@/lib/testing/fake-supabase";

// A record or a copy that could not be read whole must never pass for a draft, or for an approval with fewer shifts or
// people than it holds.

const SCHEDULE_ID = "10000000-0000-4000-8000-000000000001";
const ANNA = "20000000-0000-4000-8000-000000000001";
const MORNING = "30000000-0000-4000-8000-000000000001";
const APPROVED_AT = "2026-11-01T09:00:00+00:00";

const TABLES = {
  schedule_approvals: [
    {
      schedule_id: SCHEDULE_ID,
      approved_at: APPROVED_AT,
      approved_by_email: "planner@example.com",
      violations: [],
      confirmed_keys: [],
      critical_count: 0,
      warning_count: 0,
    },
  ],
  schedule_approval_shifts: [{ shift_id: MORNING, name: "Rano", start_minute: 360, end_minute: 840 }],
  schedule_approval_employees: [
    {
      employee_id: ANNA,
      display_name: "Nowak Anna",
      fte_numerator: 1,
      fte_denominator: 1,
      worked_minutes: 480,
      norm_minutes: 2400,
    },
  ],
};

const SHIFTS = [{ shiftId: MORNING, name: "Rano", startMinute: 360, endMinute: 840 }];

// The two ways a copy of one row is not shown to be complete.
const INCOMPLETE: { fault: ReadFault; cause: string }[] = [
  { fault: "cut", cause: "the answer has 1 of 2 rows." },
  { fault: "no_count", cause: "the database gave no exact count to check the answer against." },
];

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("getApproval", () => {
  it("returns the record with its copies when every read is whole", async () => {
    const { client } = fakeSupabase({ tables: TABLES });

    await expect(getApproval(client, SCHEDULE_ID)).resolves.toStrictEqual({
      scheduleId: SCHEDULE_ID,
      approvedAt: APPROVED_AT,
      approvedByEmail: "planner@example.com",
      violations: [],
      confirmedKeys: [],
      criticalCount: 0,
      warningCount: 0,
      shifts: SHIFTS,
      employees: [
        {
          employeeId: ANNA,
          displayName: "Nowak Anna",
          fte: { numerator: 1, denominator: 1 },
          workedMinutes: 480,
          normMinutes: 2400,
        },
      ],
    });
  });

  it("returns null when there is no record, without reading any copy", async () => {
    const { client, requests } = fakeSupabase({ tables: { schedule_approvals: [] } });

    await expect(getApproval(client, SCHEDULE_ID)).resolves.toBeNull();
    expect(callsOf(requests)).toStrictEqual(["GET /rest/v1/schedule_approvals"]);
  });

  it.each([
    { table: "schedule_approvals", action: "get" },
    { table: "schedule_approval_shifts", action: "schedule_approval_shifts" },
    { table: "schedule_approval_employees", action: "schedule_approval_employees" },
  ])("throws when the read of $table fails", async ({ table, action }) => {
    const { client, requests } = fakeSupabase({ tables: TABLES, faults: { [table]: "error" } });

    await expect(getApproval(client, SCHEDULE_ID)).rejects.toThrow(`Reading approvals failed (${action}).`);
    expect(callsOf(requests)).toContain(`GET /rest/v1/${table}`);
  });

  it.each(
    ["schedule_approval_shifts", "schedule_approval_employees"].flatMap((table) =>
      INCOMPLETE.map((incomplete) => ({ table, ...incomplete })),
    ),
  )("throws when the read of $table gives $fault", async ({ table, fault, cause }) => {
    const { client, requests } = fakeSupabase({ tables: TABLES, faults: { [table]: fault } });

    await expect(getApproval(client, SCHEDULE_ID)).rejects.toThrow(`Reading approvals failed (${table}): ${cause}`);
    expect(callsOf(requests)).toContain(`GET /rest/v1/${table}`);
  });
});

describe("getApprovalShifts", () => {
  it("returns the copies of the shifts when the read is whole", async () => {
    const { client } = fakeSupabase({ tables: TABLES });

    await expect(getApprovalShifts(client, SCHEDULE_ID)).resolves.toStrictEqual(SHIFTS);
  });

  it.each([{ fault: "error" as const, cause: "" }, ...INCOMPLETE])(
    "throws when the read of the copies gives $fault",
    async ({ fault, cause }) => {
      const { client, requests } = fakeSupabase({ tables: TABLES, faults: { schedule_approval_shifts: fault } });
      const message = `Reading approvals failed (schedule_approval_shifts)${cause === "" ? "." : `: ${cause}`}`;

      await expect(getApprovalShifts(client, SCHEDULE_ID)).rejects.toThrow(message);
      expect(callsOf(requests)).toStrictEqual(["GET /rest/v1/schedule_approval_shifts"]);
    },
  );
});

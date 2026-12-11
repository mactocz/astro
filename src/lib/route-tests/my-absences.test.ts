import type { APIContext } from "astro";
import { afterEach, describe, expect, it, vi } from "vitest";
import { callsOf, fakeSupabase, type FakeDatabase } from "@/lib/testing/fake-supabase";
import { ANNA, failedRead } from "@/lib/testing/route-fixtures";
import { POST } from "@/pages/api/my-absences";

// A report is stored at once, with no decision of the planner, so it must not be stored when the route could not tell
// whose it is or whether its days are free.

const USER_ID = "60000000-0000-4000-8000-000000000001";
const CREATED_AT = "2026-11-01T10:00:00+00:00";
// Far days: a report may not start before today.
const REPORT = { type: "sick_leave", startDate: "2090-03-06", endDate: "2090-03-08" };

/** The row the database holds after Anna's report. */
const STORED = {
  id: "40000000-0000-4000-8000-000000000001",
  employee_id: ANNA,
  type: "sick_leave",
  status: "approved",
  reported_by: "employee",
  start_date: "2090-03-06",
  end_date: "2090-03-08",
  created_at: CREATED_AT,
};

/** Anna's session in a fake database that holds `absences`, and `report`, which sends REPORT without a confirmation. */
function session({ absences = [], faults = {} }: { absences?: unknown[]; faults?: FakeDatabase["faults"] } = {}) {
  const database = fakeSupabase({
    tables: { employees: [{ id: ANNA }], absences },
    writes: { absences: { rows: [STORED] } },
    faults,
  });
  const report = async () => {
    const request = new Request("http://localhost/api/my-absences", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(REPORT),
    });
    const locals = { supabase: database.client, user: { id: USER_ID }, role: "employee" };
    const response = await POST({ request, locals } as unknown as APIContext);
    return { status: response.status, body: (await response.json()) as unknown };
  };
  return { ...database, report };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/my-absences", () => {
  it("stores a report whose days are free, for the person of the session", async () => {
    const { report, sentWrites, queryOf } = session();

    await expect(report()).resolves.toStrictEqual({
      status: 201,
      body: {
        absence: {
          id: STORED.id,
          employeeId: ANNA,
          type: "sick_leave",
          status: "approved",
          reportedBy: "employee",
          startDate: "2090-03-06",
          endDate: "2090-03-08",
          createdAt: CREATED_AT,
        },
      },
    });
    expect(sentWrites()).toStrictEqual([
      {
        method: "POST",
        path: "/rest/v1/absences",
        body: { employee_id: ANNA, type: "sick_leave", start_date: "2090-03-06", end_date: "2090-03-08" },
      },
    ]);
    // Whose employee was asked for, and the days that were checked: those of the whole report.
    expect(queryOf("GET", "employees").get("user_id")).toBe(`eq.${USER_ID}`);
    const absences = queryOf("GET", "absences");
    expect([absences.get("start_date"), absences.get("end_date")]).toStrictEqual(["lte.2090-03-08", "gte.2090-03-06"]);
  });

  it("stores nothing for days that overlap an absence of the person, without the confirmation", async () => {
    // It shares the last day of the report only.
    const leave = {
      ...STORED,
      id: "40000000-0000-4000-8000-000000000002",
      type: "vacation",
      reported_by: "planner",
      start_date: "2090-03-08",
      end_date: "2090-03-10",
    };
    const { report, requests, sentWrites } = session({ absences: [leave] });

    await expect(report()).resolves.toStrictEqual({
      status: 409,
      body: {
        error: "absence_overlaps",
        absences: [
          {
            type: "vacation",
            status: "approved",
            reportedBy: "planner",
            startDate: "2090-03-08",
            endDate: "2090-03-10",
          },
        ],
      },
    });
    expect(callsOf(requests)).toContain("GET /rest/v1/absences");
    expect(sentWrites()).toStrictEqual([]);
  });

  // The days are free when the read is whole, so only the failed read stands between the request and the write.
  it.each(["error", "cut", "no_count"] as const)(
    "stores nothing when the read of the absences gives %s",
    async (fault) => {
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const { report, requests, sentWrites } = session({ faults: { absences: fault } });

      await expect(report()).resolves.toStrictEqual({ status: 500, body: { error: "failed" } });
      expect(callsOf(requests)).toStrictEqual(["GET /rest/v1/employees", "GET /rest/v1/absences"]);
      expect(sentWrites()).toStrictEqual([]);
      const cause = `^my-absences report failed: ${failedRead("absences", fault)}`;
      expect(log).toHaveBeenLastCalledWith(expect.stringMatching(new RegExp(cause)));
    },
  );

  it("does not call the account unlinked when its employee cannot be read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { report, requests, sentWrites } = session({ faults: { employees: "error" } });

    await expect(report()).resolves.toStrictEqual({ status: 500, body: { error: "failed" } });
    expect(callsOf(requests)).toStrictEqual(["GET /rest/v1/employees"]);
    expect(sentWrites()).toStrictEqual([]);
    const cause = `^my-absences report failed: ${failedRead("employees", "error")}`;
    expect(log).toHaveBeenLastCalledWith(expect.stringMatching(new RegExp(cause)));
  });
});

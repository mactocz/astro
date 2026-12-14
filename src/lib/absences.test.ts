import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ABSENCE_LIST_LIMIT,
  assertCompleteRead,
  countPendingRequests,
  createAbsence,
  decideLeaveRequest,
  deleteAbsence,
  listAbsencesOverlapping,
  listAbsencesPage,
  removeOwnAbsence,
  updateAbsence,
} from "@/lib/absences";

const ANNA = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const ABSENCE_ID = "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("assertCompleteRead", () => {
  it.each<{ label: string; rows: number; count: number }>([
    { label: "as many rows as the database counted", rows: 12, count: 12 },
    { label: "no rows and none counted", rows: 0, count: 0 },
    { label: "more rows than counted (rows came in between the two readings)", rows: 5, count: 3 },
  ])("lets through $label", ({ rows, count }) => {
    expect(() => {
      assertCompleteRead(rows, count, "overlapping");
    }).not.toThrow();
  });

  it("refuses an answer that is shorter than the exact count, and says how much is missing and in which read", () => {
    expect(() => {
      assertCompleteRead(1000, 1203, "overlapping");
    }).toThrow("Reading absences failed (overlapping): the answer has 1000 of 1203 rows.");
  });

  it("refuses an answer cut off by a limit far below 1000 as well, so that it does not depend on the server's max_rows", () => {
    expect(() => {
      assertCompleteRead(100, 101, "overlapping");
    }).toThrow(/100 of 101 rows/);
  });

  it("refuses an answer with no exact count, as nothing then shows it to be complete", () => {
    expect(() => {
      assertCompleteRead(7, null, "overlapping");
    }).toThrow("Reading absences failed (overlapping): the database gave no exact count to check the answer against.");
  });
});

type Call = [method: string, ...args: unknown[]];

interface FakeResponse {
  data: unknown;
  error?: unknown;
  count?: number | null;
}

// A client that records every call of the query chain and answers with `response`: the chain ends where the caller awaits it,
// as that of the real client does. A function that makes more than one query gets `later` for the next ones, in order; the
// last answer is repeated.
function fakeClient(response: FakeResponse, ...later: FakeResponse[]) {
  const calls: Call[] = [];
  const responses = [response, ...later];
  let answered = 0;
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "insert", "update", "delete", "eq", "gte", "lte", "order", "limit"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder.then = (resolve: (value: unknown) => unknown) => {
    const next = responses[Math.min(answered, responses.length - 1)];
    answered += 1;
    return resolve({ error: null, count: null, ...next });
  };
  const client = {
    from: (table: string) => {
      calls.push(["from", table]);
      return builder;
    },
    rpc: (name: string, args: unknown) => {
      calls.push(["rpc", name, args]);
      return builder;
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

function row(id: string, startDate: string, endDate: string = startDate) {
  return {
    id,
    employee_id: ANNA,
    type: "vacation",
    status: "approved",
    reported_by: "planner",
    start_date: startDate,
    end_date: endDate,
    created_at: "2026-11-01T10:00:00.000Z",
  };
}

const failure = { code: "XX000", message: "boom", details: "", hint: "" };

describe("listAbsencesPage", () => {
  it("asks the database for the latest start first, then the id, and for one row more than the limit", async () => {
    const { client, calls } = fakeClient({ data: [] });

    await listAbsencesPage(client, { limit: 20 });

    expect(calls).toStrictEqual([
      ["from", "absences"],
      ["select", expect.any(String), { count: "exact" }],
      ["order", "start_date", { ascending: false }],
      ["order", "id", { ascending: true }],
      ["limit", 21],
    ]);
  });

  it("reads 501 rows by default, for the limit of 500", async () => {
    const { client, calls } = fakeClient({ data: [] });

    await listAbsencesPage(client);

    expect(ABSENCE_LIST_LIMIT).toBe(500);
    expect(calls).toContainEqual(["limit", 501]);
  });

  it("filters on the end date only when it is asked to, and then asks for the absences that end on or after that day", async () => {
    const without = fakeClient({ data: [] });
    const withCutoff = fakeClient({ data: [] });

    await listAbsencesPage(without.client);
    await listAbsencesPage(withCutoff.client, { endingFrom: "2025-11-27" });

    expect(without.calls.some(([method]) => method === "gte")).toBe(false);
    expect(withCutoff.calls).toContainEqual(["gte", "end_date", "2025-11-27"]);
  });

  it("filters on the person only when it is asked to, beside the filter on the end date", async () => {
    const without = fakeClient({ data: [] });
    const ofAnna = fakeClient({ data: [] });

    await listAbsencesPage(without.client);
    await listAbsencesPage(ofAnna.client, { employeeId: ANNA, endingFrom: "2025-11-27" });

    expect(without.calls.some(([method]) => method === "eq")).toBe(false);
    expect(ofAnna.calls).toContainEqual(["eq", "employee_id", ANNA]);
    expect(ofAnna.calls).toContainEqual(["gte", "end_date", "2025-11-27"]);
  });

  it("gives the absences as they are, in the order of sortAbsences, and no truncation for a list within the limit", async () => {
    const { client } = fakeClient({
      data: [
        row("b-2", "2026-11-03"),
        row("a-1", "2026-11-03"),
        row("c-3", "2026-12-01", "2026-12-04"),
        row("d-4", "2026-10-01"),
      ],
    });

    const { absences, truncated } = await listAbsencesPage(client, { limit: 4 });

    expect(truncated).toBe(false);
    expect(absences.map(({ id }) => id)).toStrictEqual(["c-3", "a-1", "b-2", "d-4"]);
    expect(absences[0]).toStrictEqual({
      id: "c-3",
      employeeId: ANNA,
      type: "vacation",
      status: "approved",
      reportedBy: "planner",
      startDate: "2026-12-01",
      endDate: "2026-12-04",
      createdAt: "2026-11-01T10:00:00.000Z",
    });
  });

  it("reads who entered each absence and passes it on", async () => {
    const { client, calls } = fakeClient({
      data: [{ ...row("a-1", "2026-12-01"), reported_by: "employee" }, row("b-2", "2026-11-01")],
    });

    const { absences } = await listAbsencesPage(client);

    expect(calls).toContainEqual(["select", expect.stringContaining("reported_by"), { count: "exact" }]);
    expect(absences.map(({ id, reportedBy }) => [id, reportedBy])).toStrictEqual([
      ["a-1", "employee"],
      ["b-2", "planner"],
    ]);
  });

  it("filters on the type and the status of a leave request only when it is asked for the requests", async () => {
    const without = fakeClient({ data: [] });
    const requests = fakeClient({ data: [] });

    await listAbsencesPage(without.client);
    await listAbsencesPage(requests.client, { pendingRequestsOnly: true });

    expect(without.calls.some(([method]) => method === "eq")).toBe(false);
    expect(requests.calls).toStrictEqual([
      ["from", "absences"],
      ["select", expect.any(String), { count: "exact" }],
      ["eq", "type", "vacation"],
      ["eq", "status", "requested"],
      ["order", "start_date", { ascending: false }],
      ["order", "id", { ascending: true }],
      ["limit", 501],
    ]);
  });

  it("drops the row beyond the limit and says the list is truncated", async () => {
    const { client } = fakeClient({
      data: [row("a-1", "2026-12-01"), row("b-2", "2026-11-01"), row("c-3", "2026-10-01")],
    });

    const { absences, truncated } = await listAbsencesPage(client, { limit: 2 });

    expect(truncated).toBe(true);
    expect(absences.map(({ id }) => id)).toStrictEqual(["a-1", "b-2"]);
  });

  it("says the list is truncated when the server cut the answer off below the limit, by the exact count", async () => {
    const cutOff = fakeClient({ data: [row("a-1", "2026-12-01"), row("b-2", "2026-11-01")], count: 3 });
    const complete = fakeClient({ data: [row("a-1", "2026-12-01"), row("b-2", "2026-11-01")], count: 2 });

    await expect(listAbsencesPage(cutOff.client)).resolves.toMatchObject({ truncated: true });
    await expect(listAbsencesPage(complete.client)).resolves.toMatchObject({ truncated: false });
    expect(cutOff.calls).toContainEqual(["select", expect.any(String), { count: "exact" }]);
  });

  it("is not truncated when the answer has exactly the limit", async () => {
    const { client } = fakeClient({ data: [row("a-1", "2026-12-01"), row("b-2", "2026-11-01")] });

    const { absences, truncated } = await listAbsencesPage(client, { limit: 2 });

    expect(truncated).toBe(false);
    expect(absences).toHaveLength(2);
  });

  it("gives an empty list for no rows", async () => {
    const { client } = fakeClient({ data: [] });

    await expect(listAbsencesPage(client)).resolves.toStrictEqual({ absences: [], truncated: false });
  });

  it("throws when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = fakeClient({ data: null, error: failure });

    await expect(listAbsencesPage(client)).rejects.toThrow("Reading absences failed (list).");
  });

  it.each([0, -1, 1.5, 1000, 5000, Number.NaN])(
    "throws a RangeError for the limit %j, before it reads anything",
    async (limit) => {
      const { client, calls } = fakeClient({ data: [] });

      await expect(listAbsencesPage(client, { limit })).rejects.toThrow(RangeError);
      expect(calls).toStrictEqual([]);
    },
  );
});

describe("countPendingRequests", () => {
  it("asks for the exact count of the leave requests of any days, without their rows", async () => {
    const { client, calls } = fakeClient({ data: null, count: 3 });

    await expect(countPendingRequests(client)).resolves.toBe(3);
    expect(calls).toStrictEqual([
      ["from", "absences"],
      ["select", "id", { count: "exact", head: true }],
      ["eq", "type", "vacation"],
      ["eq", "status", "requested"],
    ]);
  });

  it("gives 0 when the database counts none", async () => {
    const { client } = fakeClient({ data: null, count: 0 });

    await expect(countPendingRequests(client)).resolves.toBe(0);
  });

  it("throws when the database gives no count, which must not pass for no request", async () => {
    const { client } = fakeClient({ data: null, count: null });

    await expect(countPendingRequests(client)).rejects.toThrow(
      "Reading absences failed (count_requests): the database gave no exact count.",
    );
  });

  // PostgREST writes `*` where a count would be, and supabase-js reads that as NaN.
  it("throws when the count is not a number", async () => {
    const { client } = fakeClient({ data: null, count: Number.NaN });

    await expect(countPendingRequests(client)).rejects.toThrow(
      "Reading absences failed (count_requests): the database gave no exact count.",
    );
  });

  it("throws when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = fakeClient({ data: null, error: failure });

    await expect(countPendingRequests(client)).rejects.toThrow("Reading absences failed (count_requests).");
  });
});

describe("listAbsencesOverlapping", () => {
  it("asks for the exact count with the rows, and for the absences that share a day with the days", async () => {
    const { client, calls } = fakeClient({ data: [], count: 0 });

    await listAbsencesOverlapping(client, "2026-11-02", "2026-11-09");

    expect(calls).toStrictEqual([
      ["from", "absences"],
      ["select", expect.any(String), { count: "exact" }],
      ["lte", "start_date", "2026-11-09"],
      ["gte", "end_date", "2026-11-02"],
    ]);
  });

  it("gives the rows in the order of sortAbsences when the count matches", async () => {
    const { client } = fakeClient({ data: [row("a-1", "2026-11-03"), row("b-2", "2026-11-05")], count: 2 });

    const absences = await listAbsencesOverlapping(client, "2026-11-02", "2026-11-09");

    expect(absences.map(({ id }) => id)).toStrictEqual(["b-2", "a-1"]);
  });

  it("throws when the answer is shorter than the count, which is how a cut-off answer shows", async () => {
    const { client } = fakeClient({ data: [row("a-1", "2026-11-03")], count: 3 });

    await expect(listAbsencesOverlapping(client, "2026-11-02", "2026-11-09")).rejects.toThrow(
      "Reading absences failed (overlapping): the answer has 1 of 3 rows.",
    );
  });

  it("throws when the database gives no count", async () => {
    const { client } = fakeClient({ data: [row("a-1", "2026-11-03")], count: null });

    await expect(listAbsencesOverlapping(client, "2026-11-02", "2026-11-09")).rejects.toThrow(/no exact count/);
  });

  it("still refuses an answer that reaches the read limit of 1000 rows, although the count agrees", async () => {
    const rows = Array.from({ length: 1000 }, (_, index) => row(`id-${String(index).padStart(4, "0")}`, "2026-11-03"));
    const { client } = fakeClient({ data: rows, count: 1000 });

    await expect(listAbsencesOverlapping(client, "2026-11-02", "2026-11-09")).rejects.toThrow(
      /read limit of 1000 rows/,
    );
  });

  it("throws when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = fakeClient({ data: null, error: failure });

    await expect(listAbsencesOverlapping(client, "2026-11-02", "2026-11-09")).rejects.toThrow(
      "Reading absences failed (overlapping).",
    );
  });
});

describe("createAbsence", () => {
  const input = { employeeId: ANNA, type: "sick_leave" as const, startDate: "2026-12-07", endDate: "2026-12-09" };
  const refusal = (code: string) => ({ data: null, error: { code, message: "refused", details: "", hint: "" } });

  it("sends the four columns a session may write and gives the stored row", async () => {
    const { client, calls } = fakeClient({ data: [row(ABSENCE_ID, "2026-12-07", "2026-12-09")] });

    const result = await createAbsence(client, input);

    expect(calls).toContainEqual([
      "insert",
      { employee_id: ANNA, type: "sick_leave", start_date: "2026-12-07", end_date: "2026-12-09" },
    ]);
    expect(result.ok).toBe(true);
  });

  it.each([
    { code: "23503", error: "unknown_reference" },
    { code: "PT429", error: "limit_reached" },
  ])("answers $error for the code $code, without logging it", async ({ code, error }) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = fakeClient(refusal(code));

    await expect(createAbsence(client, input)).resolves.toStrictEqual({ ok: false, error });
    expect(log).not.toHaveBeenCalled();
  });

  it.each(["42501", "23514", "PT404", "XX000"])("answers failed for the code %s and logs it", async (code) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = fakeClient(refusal(code));

    await expect(createAbsence(client, input)).resolves.toStrictEqual({ ok: false, error: "failed" });
    expect(log).toHaveBeenCalledWith(`absences create failed: ${code} refused`);
  });
});

describe("updateAbsence", () => {
  const input = { type: "sick_leave" as const, startDate: "2026-12-07", endDate: "2026-12-09" };
  const refusal = (code: string) => ({ data: null, error: { code, message: "refused", details: "", hint: "" } });

  it("sends the three columns a session may change and gives the stored row", async () => {
    const { client, calls } = fakeClient({ data: [row(ABSENCE_ID, "2026-12-07", "2026-12-09")] });

    const result = await updateAbsence(client, ABSENCE_ID, input);

    expect(calls).toContainEqual(["update", { type: "sick_leave", start_date: "2026-12-07", end_date: "2026-12-09" }]);
    expect(calls).toContainEqual(["eq", "id", ABSENCE_ID]);
    expect(result.ok).toBe(true);
  });

  it("answers request_locked for the code PT409, without logging it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = fakeClient(refusal("PT409"));

    await expect(updateAbsence(client, ABSENCE_ID, input)).resolves.toStrictEqual({
      ok: false,
      error: "request_locked",
    });
    expect(log).not.toHaveBeenCalled();
  });

  it.each(["42501", "23514", "PT429", "XX000"])("answers failed for the code %s and logs it", async (code) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = fakeClient(refusal(code));

    await expect(updateAbsence(client, ABSENCE_ID, input)).resolves.toStrictEqual({ ok: false, error: "failed" });
    expect(log).toHaveBeenCalledWith(`absences update failed: ${code} refused`);
  });
});

describe("deleteAbsence", () => {
  const refusal = (code: string) => ({ data: null, error: { code, message: "refused", details: "", hint: "" } });

  it("removes the row with the id and is ok when it comes back", async () => {
    const { client, calls } = fakeClient({ data: [{ id: ABSENCE_ID }] });

    await expect(deleteAbsence(client, ABSENCE_ID)).resolves.toStrictEqual({ ok: true });
    expect(calls).toStrictEqual([["from", "absences"], ["delete"], ["eq", "id", ABSENCE_ID], ["select", "id"]]);
  });

  it("is not_found when no row was removed", async () => {
    const { client } = fakeClient({ data: [] });

    await expect(deleteAbsence(client, ABSENCE_ID)).resolves.toStrictEqual({ ok: false, error: "not_found" });
  });

  it("answers request_locked for the code PT409, without logging it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = fakeClient(refusal("PT409"));

    await expect(deleteAbsence(client, ABSENCE_ID)).resolves.toStrictEqual({ ok: false, error: "request_locked" });
    expect(log).not.toHaveBeenCalled();
  });

  it.each(["42501", "PT404", "XX000"])("answers failed for the code %s and logs it", async (code) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = fakeClient(refusal(code));

    await expect(deleteAbsence(client, ABSENCE_ID)).resolves.toStrictEqual({ ok: false, error: "failed" });
    expect(log).toHaveBeenCalledWith(`absences delete failed: ${code} refused`);
  });

  it("asks the database nothing for an id that is not a UUID", async () => {
    const { client, calls } = fakeClient({ data: [] });

    await expect(deleteAbsence(client, "a-1")).resolves.toStrictEqual({ ok: false, error: "not_found" });
    expect(calls).toStrictEqual([]);
  });
});

describe("decideLeaveRequest", () => {
  const refusal = (code: string) => ({ data: null, error: { code, message: "refused", details: "", hint: "" } });

  it.each(["approved", "rejected"] as const)("calls the function with the id and %s", async (decision) => {
    const { client, calls } = fakeClient({ data: null });

    await expect(decideLeaveRequest(client, ABSENCE_ID, decision)).resolves.toStrictEqual({ ok: true });
    expect(calls).toStrictEqual([["rpc", "decide_leave_request", { p_absence_id: ABSENCE_ID, p_decision: decision }]]);
  });

  it.each([
    { code: "PT404", error: "not_found" },
    { code: "PT409", error: "already_decided" },
  ])("answers $error for the code $code, without logging it", async ({ code, error }) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = fakeClient(refusal(code));

    await expect(decideLeaveRequest(client, ABSENCE_ID, "approved")).resolves.toStrictEqual({ ok: false, error });
    expect(log).not.toHaveBeenCalled();
  });

  it.each(["42501", "PT422", "XX000"])("answers failed for the code %s and logs it", async (code) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = fakeClient(refusal(code));

    await expect(decideLeaveRequest(client, ABSENCE_ID, "rejected")).resolves.toStrictEqual({
      ok: false,
      error: "failed",
    });
    expect(log).toHaveBeenCalledWith(`absences decide failed: ${code} refused`);
  });

  it("is not_found for an id that is not a UUID, and asks the database nothing", async () => {
    const { client, calls } = fakeClient({ data: null });

    await expect(decideLeaveRequest(client, "a-1", "approved")).resolves.toStrictEqual({
      ok: false,
      error: "not_found",
    });
    expect(calls).toStrictEqual([]);
  });
});

describe("removeOwnAbsence", () => {
  it("is ok when the row was removed, and asks nothing more", async () => {
    const { client, calls } = fakeClient({ data: [{ id: ABSENCE_ID }] });

    await expect(removeOwnAbsence(client, ABSENCE_ID)).resolves.toStrictEqual({ ok: true });
    expect(calls).toStrictEqual([["from", "absences"], ["delete"], ["eq", "id", ABSENCE_ID], ["select", "id"]]);
  });

  it("is ok when nothing was removed and the session sees no such row", async () => {
    const { client, calls } = fakeClient({ data: [] }, { data: [] });

    await expect(removeOwnAbsence(client, ABSENCE_ID)).resolves.toStrictEqual({ ok: true });
    expect(calls.slice(4)).toStrictEqual([
      ["from", "absences"],
      ["select", "id"],
      ["eq", "id", ABSENCE_ID],
    ]);
  });

  it("is not_removable when nothing was removed and the session still sees the row", async () => {
    const { client } = fakeClient({ data: [] }, { data: [{ id: ABSENCE_ID }] });

    await expect(removeOwnAbsence(client, ABSENCE_ID)).resolves.toStrictEqual({ ok: false, error: "not_removable" });
  });

  it("fails when the delete fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = fakeClient({ data: null, error: failure });

    await expect(removeOwnAbsence(client, ABSENCE_ID)).resolves.toStrictEqual({ ok: false, error: "failed" });
  });

  it("fails when the read after a delete that removed nothing fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = fakeClient({ data: [] }, { data: null, error: failure });

    await expect(removeOwnAbsence(client, ABSENCE_ID)).resolves.toStrictEqual({ ok: false, error: "failed" });
  });

  it("asks the database nothing for an id that is not a UUID", async () => {
    const { client, calls } = fakeClient({ data: [] });

    await expect(removeOwnAbsence(client, "a-1")).resolves.toStrictEqual({ ok: true });
    expect(calls).toStrictEqual([]);
  });
});

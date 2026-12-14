import { afterEach, describe, expect, it, vi } from "vitest";
import { countAssignments, listAssignments } from "@/lib/assignments";
import { callsOf, fakeSupabase } from "@/lib/testing/fake-supabase";

const SCHEDULE_ID = "10000000-0000-4000-8000-000000000001";
const MORNING = "30000000-0000-4000-8000-000000000001";

/** `length` entries of one shift and day, in the order of `sortAssignments`: by the id of the person. */
const rows = (length: number) =>
  Array.from({ length }, (_, index) => ({
    shift_id: MORNING,
    day_offset: 0,
    employee_id: `20000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    source: "manual",
  }));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("listAssignments", () => {
  it("returns 999 entries, one below the read limit", async () => {
    const stored = rows(999);
    const { client } = fakeSupabase({ tables: { schedule_assignments: stored } });

    await expect(listAssignments(client, SCHEDULE_ID)).resolves.toStrictEqual(
      stored.map(({ employee_id }) => ({ shiftId: MORNING, dayOffset: 0, employeeId: employee_id, source: "manual" })),
    );
  });

  it("refuses an answer of 1000 rows, though the database counted no more", async () => {
    const { client, requests } = fakeSupabase({ tables: { schedule_assignments: rows(1000) } });

    await expect(listAssignments(client, SCHEDULE_ID)).rejects.toThrow(
      "Reading assignments failed (list): the answer reached the read limit of 1000 rows.",
    );
    expect(callsOf(requests)).toStrictEqual(["GET /rest/v1/schedule_assignments"]);
  });
});

describe("countAssignments", () => {
  it("gives the number the database counted", async () => {
    const { client, requests } = fakeSupabase({ tables: { schedule_assignments: rows(2) } });

    await expect(countAssignments(client, SCHEDULE_ID)).resolves.toBe(2);
    expect(callsOf(requests)).toStrictEqual(["HEAD /rest/v1/schedule_assignments"]);
  });

  it("throws when the database fails instead of counting none", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client, requests } = fakeSupabase({
      tables: { schedule_assignments: rows(2) },
      faults: { schedule_assignments: "error" },
    });

    await expect(countAssignments(client, SCHEDULE_ID)).rejects.toThrow("Reading assignments failed (count).");
    expect(callsOf(requests)).toStrictEqual(["HEAD /rest/v1/schedule_assignments"]);
  });
});

import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listMySchedule } from "@/lib/my-schedule";

const SCHEDULE = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";

afterEach(() => {
  vi.restoreAllMocks();
});

// A client that records every call of a function and answers with `response`.
function fakeClient(response: { data: unknown; error?: unknown; count?: number | null }) {
  const calls: unknown[][] = [];
  const client = {
    rpc: (...args: unknown[]) => {
      calls.push(args);
      return Promise.resolve({ error: null, count: null, ...response });
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    schedule_id: SCHEDULE,
    start_date: "2026-11-23",
    approved_at: "2026-11-20T10:11:12.504729+00:00",
    day_offset: 2,
    shift_name: "Noc",
    start_minute: 1320,
    end_minute: 360,
    changed: false,
    on_roster: true,
    ...overrides,
  };
}

const empty = { day_offset: null, shift_name: null, start_minute: null, end_minute: null };

describe("listMySchedule", () => {
  it("calls my_schedule with the day to read from and asks for the exact count of the rows", async () => {
    const { client, calls } = fakeClient({ data: [], count: 0 });

    await expect(listMySchedule(client, "2026-11-15")).resolves.toStrictEqual([]);

    expect(calls).toStrictEqual([["my_schedule", { p_since: "2026-11-15" }, { count: "exact" }]]);
  });

  it("gives every column under its own name, the nulls of a schedule without shifts included", async () => {
    const { client } = fakeClient({ data: [row(), row(empty)], count: 2 });

    await expect(listMySchedule(client, "2026-11-15")).resolves.toStrictEqual([
      {
        scheduleId: SCHEDULE,
        startDate: "2026-11-23",
        approvedAt: "2026-11-20T10:11:12.504729+00:00",
        dayOffset: 2,
        shiftName: "Noc",
        startMinute: 1320,
        endMinute: 360,
        changed: false,
        onRoster: true,
      },
      {
        scheduleId: SCHEDULE,
        startDate: "2026-11-23",
        approvedAt: "2026-11-20T10:11:12.504729+00:00",
        dayOffset: null,
        shiftName: null,
        startMinute: null,
        endMinute: null,
        changed: false,
        onRoster: true,
      },
    ]);
  });

  it("gives the two flags of a new version that leaves the employee out", async () => {
    const { client } = fakeClient({ data: [row({ ...empty, changed: true, on_roster: false })], count: 1 });

    const [mapped] = await listMySchedule(client, "2026-11-15");

    expect([mapped.changed, mapped.onRoster]).toStrictEqual([true, false]);
  });

  it("reads an answer without the version columns as unchanged and still on the roster", async () => {
    // The function as it was before the versions, for code deployed ahead of its migration.
    const { client } = fakeClient({ data: [row({ changed: undefined, on_roster: undefined })], count: 1 });

    const [mapped] = await listMySchedule(client, "2026-11-15");

    expect([mapped.changed, mapped.onRoster]).toStrictEqual([false, true]);
  });

  it("copies the nine columns only", async () => {
    const { client } = fakeClient({ data: [row({ label: "secret" })], count: 1 });

    const [mapped] = await listMySchedule(client, "2026-11-15");

    expect(Object.keys(mapped).sort()).toStrictEqual(
      [
        "approvedAt",
        "changed",
        "dayOffset",
        "endMinute",
        "onRoster",
        "scheduleId",
        "shiftName",
        "startDate",
        "startMinute",
      ].sort(),
    );
  });

  it("throws when the database fails, and logs the code and the message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = fakeClient({ data: null, error: { code: "XX000", message: "boom", details: "", hint: "" } });

    await expect(listMySchedule(client, "2026-11-15")).rejects.toThrow("Reading my_schedule failed (list).");
    expect(log).toHaveBeenCalledWith("my_schedule list failed: XX000 boom");
  });

  it("throws when the answer is shorter than the count, which is how a cut-off answer shows", async () => {
    const { client } = fakeClient({ data: [row()], count: 3 });

    await expect(listMySchedule(client, "2026-11-15")).rejects.toThrow(
      "Reading my_schedule failed (list): the answer has 1 of 3 rows.",
    );
  });

  it("throws when the database gives no count", async () => {
    const { client } = fakeClient({ data: [row()], count: null });

    await expect(listMySchedule(client, "2026-11-15")).rejects.toThrow(/no exact count/);
  });

  it("takes 999 rows and refuses 1000, although the count agrees", async () => {
    const rows = (length: number) => Array.from({ length }, () => row());
    const within = fakeClient({ data: rows(999), count: 999 });
    const reached = fakeClient({ data: rows(1000), count: 1000 });

    await expect(listMySchedule(within.client, "2026-11-15")).resolves.toHaveLength(999);
    await expect(listMySchedule(reached.client, "2026-11-15")).rejects.toThrow(/read limit of 1000 rows/);
  });
});

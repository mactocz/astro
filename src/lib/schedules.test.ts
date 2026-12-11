import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getSchedule, listSchedules, listScheduleVersions } from "@/lib/schedules";
import { callsOf, fakeSupabase } from "@/lib/testing/fake-supabase";

// A failed read must not look like a schedule that is not there, or like a list with nothing on it.

const SCHEDULE_ID = "10000000-0000-4000-8000-000000000001";
const SERIES_ID = "50000000-0000-4000-8000-000000000001";

interface Read {
  name: string;
  table: string;
  /** What the module calls the read in its error. */
  action: string;
  read: (client: SupabaseClient) => Promise<unknown>;
  /** The answer when the database is read and holds nothing. */
  nothing: unknown;
}

const READS: Read[] = [
  {
    name: "getSchedule",
    table: "schedules",
    action: "get",
    read: (client) => getSchedule(client, SCHEDULE_ID),
    nothing: null,
  },
  {
    name: "listSchedules",
    table: "schedule_summaries",
    action: "list",
    read: (client) => listSchedules(client),
    nothing: { schedules: [], truncated: false },
  },
  {
    name: "listScheduleVersions",
    table: "schedules",
    action: "versions",
    read: (client) => listScheduleVersions(client, SERIES_ID),
    nothing: [],
  },
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each(READS)("$name", ({ table, action, read, nothing }) => {
  it("answers with nothing when the database holds nothing", async () => {
    const { client } = fakeSupabase({ tables: { [table]: [] } });

    await expect(read(client)).resolves.toStrictEqual(nothing);
  });

  it("throws when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client, requests } = fakeSupabase({ tables: { [table]: [] }, faults: { [table]: "error" } });

    await expect(read(client)).rejects.toThrow(`Reading schedules failed (${action}).`);
    expect(callsOf(requests)).toStrictEqual([`GET /rest/v1/${table}`]);
  });
});

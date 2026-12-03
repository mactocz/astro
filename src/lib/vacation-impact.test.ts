import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readVacationImpactData } from "@/lib/vacation-impact";

const ANNA = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const PIOTR = "2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a";
const SHIFT = "3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a7b";
const SCHEDULE = "4f5a6b7c-8d9e-4f0a-9b2c-3d4e5f6a7b8c";

const REQUEST = { employeeId: ANNA, startDate: "2026-12-02", endDate: "2026-12-03" };

afterEach(() => {
  vi.restoreAllMocks();
});

type Call = [method: string, ...args: unknown[]];

interface FakeResponse {
  data: unknown;
  error?: unknown;
  count?: number | null;
}

// A client that records every call of the query chain; each awaited chain gets the next of `responses`.
function fakeClient(...responses: FakeResponse[]) {
  const calls: Call[] = [];
  let answered = 0;
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "gte", "lte", "in", "order", "limit"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder.then = (resolve: (value: unknown) => unknown) => {
    const next = responses[answered];
    answered += 1;
    return resolve({ error: null, count: null, ...next });
  };
  const client = {
    from: (table: string) => {
      calls.push(["from", table]);
      return builder;
    },
  };
  const tables = () => calls.filter(([method]) => method === "from").map(([, table]) => table);
  return { client: client as unknown as SupabaseClient, calls, tables };
}

const assignedRow = (scheduleId: string, dayOffset = 2) => ({
  schedule_id: scheduleId,
  shift_id: SHIFT,
  day_offset: dayOffset,
});

const assignedRows = (...rows: ReturnType<typeof assignedRow>[]): FakeResponse => ({ data: rows, count: rows.length });

const summaryRow = (id: string) => ({
  id,
  start_date: "2026-11-30",
  label: "Sklep",
  status: "draft",
  version: 1,
  superseded: false,
});

function scheduleRow(id: string, employeeIds: string[] = [ANNA, PIOTR]) {
  return {
    id,
    schedule_staffing: [
      // A cell the person is not in, which is read with the schedule and left out.
      {
        shift_id: SHIFT,
        day_offset: 5,
        required_count: 1,
        shifts: { name: "Ranna", start_minute: 360, end_minute: 840 },
        schedule_assignments: [{ employee_id: PIOTR }],
      },
      {
        shift_id: SHIFT,
        day_offset: 2,
        required_count: 2,
        shifts: { name: "Ranna", start_minute: 360, end_minute: 840 },
        schedule_assignments: employeeIds.map((employee_id) => ({ employee_id })),
      },
    ],
    schedule_approval_shifts: [{ shift_id: SHIFT, name: "Dawna", start_minute: 420, end_minute: 900 }],
  };
}

const absenceRows: FakeResponse = {
  data: [
    {
      id: "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a",
      employee_id: PIOTR,
      type: "sick_leave",
      status: "approved",
      reported_by: "planner",
      start_date: "2026-12-02",
      end_date: "2026-12-02",
      created_at: "2026-11-01T10:00:00.000Z",
    },
  ],
  count: 1,
};

const failure = { code: "XX000", message: "boom", details: "", hint: "" };

describe("readVacationImpactData", () => {
  it("starts with the assignments of the person in the schedules of the window, and stops when there are none", async () => {
    const { client, calls } = fakeClient(assignedRows());

    await expect(readVacationImpactData(client, REQUEST)).resolves.toStrictEqual({
      schedules: [],
      absences: [],
      truncated: false,
    });
    expect(calls).toStrictEqual([
      ["from", "schedule_assignments"],
      [
        "select",
        "schedule_id, shift_id, day_offset, schedule_staffing!inner(schedules!inner(start_date))",
        { count: "exact" },
      ],
      ["eq", "employee_id", ANNA],
      ["gte", "schedule_staffing.schedules.start_date", "2026-11-25"],
      ["lte", "schedule_staffing.schedules.start_date", "2026-12-03"],
    ]);
  });

  it("reads those schedules, the cells of the person in them and the absences around the request", async () => {
    const { client, calls, tables } = fakeClient(
      assignedRows(assignedRow(SCHEDULE)),
      { data: [summaryRow(SCHEDULE)] },
      { data: [scheduleRow(SCHEDULE)] },
      absenceRows,
    );

    const result = await readVacationImpactData(client, REQUEST);

    expect(result.truncated).toBe(false);
    expect(result.schedules).toStrictEqual([
      {
        id: SCHEDULE,
        startDate: "2026-11-30",
        label: "Sklep",
        status: "draft",
        version: 1,
        superseded: false,
        cells: [
          {
            shiftId: SHIFT,
            dayOffset: 2,
            requiredCount: 2,
            employeeIds: [ANNA, PIOTR],
            shift: { name: "Ranna", startMinute: 360, endMinute: 840 },
          },
        ],
        approvedShifts: [{ shiftId: SHIFT, name: "Dawna", startMinute: 420, endMinute: 900 }],
      },
    ]);
    expect(result.absences.map(({ employeeId }) => employeeId)).toStrictEqual([PIOTR]);
    expect(tables()).toStrictEqual(["schedule_assignments", "schedule_summaries", "schedules", "absences"]);
    expect(calls).toEqual(
      expect.arrayContaining([
        ["in", "id", [SCHEDULE]],
        ["eq", "superseded", false],
        ["order", "start_date"],
        ["order", "id"],
        ["limit", 31],
        // From the day before the request to the day after it.
        ["lte", "start_date", "2026-12-04"],
        ["gte", "end_date", "2026-12-01"],
      ]),
    );
  });

  it("reads nothing further when every schedule with a shift of the person is superseded", async () => {
    const { client, tables } = fakeClient(assignedRows(assignedRow(SCHEDULE)), { data: [] });

    await expect(readVacationImpactData(client, REQUEST)).resolves.toStrictEqual({
      schedules: [],
      absences: [],
      truncated: false,
    });
    expect(tables()).toStrictEqual(["schedule_assignments", "schedule_summaries"]);
  });

  it("keeps the first 30 schedules and says that there are more", async () => {
    const ids = Array.from({ length: 31 }, (_unused, index) => `schedule-${String(index).padStart(2, "0")}`);
    const { client, calls } = fakeClient(
      assignedRows(...ids.map((id) => assignedRow(id))),
      { data: ids.map(summaryRow) },
      { data: ids.slice(0, 30).map((id) => scheduleRow(id)) },
      absenceRows,
    );

    const result = await readVacationImpactData(client, REQUEST);

    expect(result.truncated).toBe(true);
    expect(result.schedules.map(({ id }) => id)).toStrictEqual(ids.slice(0, 30));
    expect(calls.filter(([method]) => method === "in")).toStrictEqual([
      ["in", "id", ids],
      ["in", "id", ids.slice(0, 30)],
    ]);
  });

  it.each<{ label: string; count: number | null; message: RegExp }>([
    { label: "shorter than the count", count: 2, message: /the answer has 1 of 2 rows/ },
    { label: "without a count", count: null, message: /no exact count/ },
  ])("throws when the answer about the assignments is $label", async ({ count, message }) => {
    const { client, tables } = fakeClient({ data: [assignedRow(SCHEDULE)], count });

    await expect(readVacationImpactData(client, REQUEST)).rejects.toThrow(message);
    expect(tables()).toStrictEqual(["schedule_assignments"]);
  });

  it.each<{ label: string; assigned: ReturnType<typeof assignedRow>[]; rows: unknown[] }>([
    { label: "a schedule", assigned: [assignedRow(SCHEDULE)], rows: [] },
    { label: "a cell", assigned: [assignedRow(SCHEDULE, 3)], rows: [scheduleRow(SCHEDULE)] },
    { label: "the person in a cell", assigned: [assignedRow(SCHEDULE)], rows: [scheduleRow(SCHEDULE, [PIOTR])] },
  ])("throws when the answer about the schedules misses $label", async ({ assigned, rows }) => {
    const { client } = fakeClient(assignedRows(...assigned), { data: [summaryRow(SCHEDULE)] }, { data: rows });

    await expect(readVacationImpactData(client, REQUEST)).rejects.toThrow(/missing from the answer/);
  });

  it.each([
    { scope: "schedule_assignments", before: 0 },
    { scope: "schedule_summaries", before: 1 },
    { scope: "schedules", before: 2 },
  ])("throws when the read of $scope fails, and logs the code and the message", async ({ scope, before }) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const answers = [assignedRows(assignedRow(SCHEDULE)), { data: [summaryRow(SCHEDULE)] }];
    const { client } = fakeClient(...answers.slice(0, before), { data: null, error: failure });

    await expect(readVacationImpactData(client, REQUEST)).rejects.toThrow(`Reading ${scope} failed (impact).`);
    expect(log).toHaveBeenCalledWith(`${scope} impact failed: XX000 boom`);
  });

  it("throws when the absences cannot be read in full", async () => {
    const { client } = fakeClient(
      assignedRows(assignedRow(SCHEDULE)),
      { data: [summaryRow(SCHEDULE)] },
      { data: [scheduleRow(SCHEDULE)] },
      { data: absenceRows.data, count: 2 },
    );

    await expect(readVacationImpactData(client, REQUEST)).rejects.toThrow(/the answer has 1 of 2 rows/);
  });
});

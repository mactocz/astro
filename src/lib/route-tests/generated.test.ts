import type { APIContext } from "astro";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GenerationRequest } from "@/lib/services/assignment";
import { callsOf, fakeSupabase, type FakeDatabase } from "@/lib/testing/fake-supabase";
import { BROKEN_DRAFT_READS, PIOTR, SCHEDULE_ID, buildRouteFixture, failedRead } from "@/lib/testing/route-fixtures";
import { DELETE, POST } from "@/pages/api/schedules/[id]/generated";

// The route stores a proposal without counting the rules, so what it must hold on to is that an out-of-date page or a read
// that failed stores nothing, and that a removal never reports "there was nothing" about a schedule it could not look at.

const ENDPOINT = `http://localhost/api/schedules/${SCHEDULE_ID}/generated`;

/**
 * A draft whose Monday needs two people and has Anna alone, in a fake database, and `add`, which sends what its page would
 * to put Piotr beside her, with `changes` to it.
 */
async function draft(faults: FakeDatabase["faults"] = {}) {
  const { tables, shown } = await buildRouteFixture({ work: [{ day: 0, start: "08:00", end: "16:00" }], required: 2 });
  const [{ shiftId }] = shown.assignments;
  const database = fakeSupabase({ tables, writes: { schedule_assignments: { count: 1 } }, faults });
  const add = async (changes: Partial<GenerationRequest> = {}) => {
    const request = new Request(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...shown, additions: [{ shiftId, dayOffset: 0, employeeId: PIOTR }], ...changes }),
    });
    const context = { request, locals: { supabase: database.client }, params: { id: SCHEDULE_ID } };
    const response = await POST(context as unknown as APIContext);
    return { status: response.status, body: (await response.json()) as unknown };
  };
  return { ...database, add, shiftId };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/schedules/[id]/generated", () => {
  it("stores the proposal of an up-to-date page as generated entries", async () => {
    const { add, shiftId, sentWrites } = await draft();

    await expect(add()).resolves.toStrictEqual({ status: 200, body: { added: 1 } });
    expect(sentWrites()).toStrictEqual([
      {
        method: "POST",
        path: "/rest/v1/schedule_assignments",
        body: [{ schedule_id: SCHEDULE_ID, shift_id: shiftId, day_offset: 0, employee_id: PIOTR, source: "generated" }],
      },
    ]);
  });

  it.each([
    { page: "another fingerprint of the data", changes: { basis: "0".repeat(64) } },
    { page: "other assignments on the screen", changes: { assignments: [] } },
  ])("stores nothing for an out-of-date page with $page", async ({ changes }) => {
    const { add, sentWrites } = await draft();

    await expect(add(changes)).resolves.toStrictEqual({ status: 409, body: { error: "schedule_changed" } });
    expect(sentWrites()).toStrictEqual([]);
  });

  // The proposal is the one that is stored when the reads are whole, and the rows of a cut answer are all there: only the
  // failed read stands between the request and the write.
  it.each(BROKEN_DRAFT_READS)(
    "stores nothing when the read of $table gives $fault",
    async ({ table, fault, cause }) => {
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const { add, requests, sentWrites } = await draft({ [table]: fault });

      await expect(add()).resolves.toStrictEqual({ status: 500, body: { error: "failed" } });
      expect(callsOf(requests)).toContain(`GET /rest/v1/${table}`);
      expect(sentWrites()).toStrictEqual([]);
      expect(log).toHaveBeenLastCalledWith(expect.stringMatching(new RegExp(`^generated add failed: ${cause}`)));
    },
  );
});

describe("DELETE /api/schedules/[id]/generated", () => {
  // The database removes nothing from an approved schedule either, without an error, so after 0 removed the route reads
  // whether the schedule is approved.
  const CALLS = ["DELETE /rest/v1/schedule_assignments", "GET /rest/v1/schedules"];

  /** A draft with nothing generated on it: the read of the approved schedule of this id finds none. */
  function removal(faults: FakeDatabase["faults"] = {}) {
    const database = fakeSupabase({
      tables: { schedules: [] },
      writes: { schedule_assignments: { count: 0 } },
      faults,
    });
    const remove = async () => {
      const context = { locals: { supabase: database.client }, params: { id: SCHEDULE_ID } };
      const response = await DELETE(context as unknown as APIContext);
      return { status: response.status, body: (await response.json()) as unknown };
    };
    return { ...database, remove };
  }

  it("removes the generated entries of this schedule only and says how many", async () => {
    const database = fakeSupabase({ writes: { schedule_assignments: { count: 2 } } });
    const context = { locals: { supabase: database.client }, params: { id: SCHEDULE_ID } };

    const response = await DELETE(context as unknown as APIContext);

    await expect(response.json()).resolves.toStrictEqual({ removed: 2 });
    const query = database.queryOf("DELETE", "schedule_assignments");
    expect([query.get("schedule_id"), query.get("source")]).toStrictEqual([`eq.${SCHEDULE_ID}`, "eq.generated"]);
  });

  it("answers that none were removed from a draft with nothing generated", async () => {
    const { remove, requests } = removal();

    await expect(remove()).resolves.toStrictEqual({ status: 200, body: { removed: 0 } });
    expect(callsOf(requests)).toStrictEqual(CALLS);
  });

  it("does not answer that none were removed when the status of the schedule cannot be read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { remove, requests } = removal({ schedules: "error" });

    await expect(remove()).resolves.toStrictEqual({ status: 500, body: { error: "failed" } });
    expect(callsOf(requests)).toStrictEqual(CALLS);
    const cause = `^generated remove failed: ${failedRead("schedules", "error")}`;
    expect(log).toHaveBeenLastCalledWith(expect.stringMatching(new RegExp(cause)));
  });
});

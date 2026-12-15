import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callsOf, fakeSupabase } from "@/lib/testing/fake-supabase";
import { ANNA } from "@/lib/testing/route-fixtures";
import { POST } from "@/pages/api/employees/[id]/invite";
import type { Role } from "@/types";

// The one route with the service-role key, so it asks for the role itself and does not lean on the gate alone. Over
// HTTP this cannot be seen, because the gate turns the same callers away first.

const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn(() => null) }));
// The module is replaced and never imported here: it reads `astro:env/server`, and only the route may import it.
vi.mock("@/lib/supabase-admin", () => ({ createAdminClient }));

/** A request to invite Anna from a session of `role`. The database is given no answer, so any read fails the test. */
async function invite(role: Role | null) {
  const { client, requests } = fakeSupabase({});
  const context = { locals: { supabase: client, role }, params: { id: ANNA } };
  const response = await POST(context as unknown as APIContext);
  return {
    status: response.status,
    cacheControl: response.headers.get("cache-control"),
    body: (await response.json()) as unknown,
    calls: callsOf(requests),
  };
}

beforeEach(() => {
  createAdminClient.mockClear();
});

describe("POST /api/employees/[id]/invite", () => {
  it.each<[string, Role | null]>([
    ["an employee", "employee"],
    ["an account without a role", null],
  ])("turns %s away before the admin client is made", async (_caller, role) => {
    await expect(invite(role)).resolves.toStrictEqual({
      status: 403,
      cacheControl: "no-store",
      body: { error: "forbidden" },
      calls: [],
    });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  // The positive control: the planner gets past the role to the next check, the missing admin client.
  it("lets the planner through", async () => {
    await expect(invite("planner")).resolves.toMatchObject({ status: 503, body: { error: "not_configured" } });
    expect(createAdminClient).toHaveBeenCalledOnce();
  });
});

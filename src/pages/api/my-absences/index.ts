import type { APIContext, APIRoute } from "astro";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAbsence, listAbsencesOverlapping, removeOwnAbsence } from "@/lib/absences";
import { findEmployeeIdByUserId } from "@/lib/employees";
import { jsonResponse, readJsonBody } from "@/lib/json-response";
import { isUuid } from "@/lib/postgrest";
import { absencesOfRoster } from "@/lib/services/absence";
import { warsawDate } from "@/lib/services/my-schedule";
import { overlappingOwnAbsences, validateOwnAbsenceInput } from "@/lib/services/own-absence";

export const prerender = false;

// The absences an employee reports themselves (S-13) and the leave they ask for (S-14): adding one and removing it again.
// The person is always the one the session belongs to; an id of a person in the body is ignored. So is a status: the
// database sets it, and stores a `vacation` as `requested`, a leave request. The gate opens the path to every signed-in
// account with a role, so this route turns away everyone but an employee. What an employee may write and remove is also
// kept by the database (row-level security and triggers), which has one limit for the requests and one for the reports;
// both answer 429 `report_limit`.

// The confirmation that the report may overlap another absence. It is no part of the report, so it is read from the raw
// body and never reaches the validation. Only the boolean true confirms.
function readConfirmation(body: unknown): boolean {
  return typeof body === "object" && body !== null && (body as Record<string, unknown>).confirmOverlap === true;
}

type Owner = { ok: true; supabase: SupabaseClient; employeeId: string } | { ok: false; response: Response };

// The employee behind the request, or the answer that turns it away.
async function findOwner({ locals }: APIContext): Promise<Owner> {
  const { supabase, user, role } = locals;
  if (role !== "employee") {
    return { ok: false, response: jsonResponse(403, { error: "forbidden" }) };
  }
  if (!supabase || !user) {
    return { ok: false, response: jsonResponse(503, { error: "not_configured" }) };
  }
  const employeeId = await findEmployeeIdByUserId(supabase, user.id);
  return employeeId === null
    ? { ok: false, response: jsonResponse(409, { error: "not_linked" }) }
    : { ok: true, supabase, employeeId };
}

// A read or a write that threw; the data modules have logged the database error.
function failed(action: string, error: unknown): Response {
  // eslint-disable-next-line no-console -- the only trace of the failure, visible in `wrangler tail`
  console.error(`my-absences ${action} failed: ${error instanceof Error ? error.message : "unknown error"}`);
  return jsonResponse(500, { error: "failed" });
}

// The body is `{ type, startDate, endDate }` and the optional `confirmOverlap`. A report that shares days with an absence
// the person already has is stored only with the confirmation; without it the answer lists those absences.
export const POST: APIRoute = async (context) => {
  try {
    const owner = await findOwner(context);
    if (!owner.ok) {
      return owner.response;
    }
    const { supabase, employeeId } = owner;

    const parsed = await readJsonBody(context.request);
    if (!parsed.ok) {
      return parsed.response;
    }
    const validation = validateOwnAbsenceInput(parsed.body, warsawDate(new Date()));
    if (!validation.ok) {
      return jsonResponse(422, { errors: validation.errors });
    }
    const input = validation.value;

    if (!readConfirmation(parsed.body)) {
      const read = await listAbsencesOverlapping(supabase, input.startDate, input.endDate);
      const overlapping = overlappingOwnAbsences(absencesOfRoster(read, [employeeId]), input);
      if (overlapping.length > 0) {
        return jsonResponse(409, {
          error: "absence_overlaps",
          absences: overlapping.map(({ type, status, reportedBy, startDate, endDate }) => ({
            type,
            status,
            reportedBy,
            startDate,
            endDate,
          })),
        });
      }
    }

    const result = await createAbsence(supabase, { employeeId, ...input });
    if (result.ok) {
      return jsonResponse(201, { absence: result.absence });
    }
    if (result.error === "limit_reached") {
      return jsonResponse(429, { error: "report_limit" });
    }
    return jsonResponse(500, { error: "failed" });
  } catch (error) {
    return failed("report", error);
  }
};

// Removes the absence named by `?id=`; no body. The id is a query parameter because the access table matches paths exactly.
// An absence that is gone already (or that the session cannot see) answers 200; one the person sees but may not remove
// answers 409.
export const DELETE: APIRoute = async (context) => {
  try {
    const owner = await findOwner(context);
    if (!owner.ok) {
      return owner.response;
    }

    const id = context.url.searchParams.get("id");
    if (id === null || !isUuid(id)) {
      return jsonResponse(404, { error: "not_found" });
    }

    const result = await removeOwnAbsence(owner.supabase, id);
    if (result.ok) {
      return jsonResponse(200, { ok: true });
    }
    if (result.error === "not_removable") {
      return jsonResponse(409, { error: "not_removable" });
    }
    return jsonResponse(500, { error: "failed" });
  } catch (error) {
    return failed("remove", error);
  }
};

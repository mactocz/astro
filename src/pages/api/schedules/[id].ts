import type { APIRoute } from "astro";
import { jsonResponse, readJsonBody } from "@/lib/json-response";
import { isUuid } from "@/lib/postgrest";
import { discardScheduleVersion, saveSchedule } from "@/lib/schedules";
import { PERIOD_LOCKED_MESSAGE, validateScheduleInput } from "@/lib/services/schedule";

export const prerender = false;

// The confirmation that assignments may go with a removed cell or person: the token of the set the planner was asked
// about, as the 409 below names it. It is no part of the schedule, so it is read from the raw body and never reaches
// validateScheduleInput. Only a string that is not empty counts; anything else is no confirmation, and the database takes
// the token of another set for none either.
function readRemovalToken(body: unknown): string | null {
  const token = typeof body === "object" && body !== null ? (body as Record<string, unknown>).removalToken : null;
  return typeof token === "string" && token !== "" ? token : null;
}

// Access is decided by the middleware gate (planner-only by default), so only planners get this far. The body describes
// the whole schedule, so it carries every field, as the form sends them, and the optional `removalToken`.
export const PUT: APIRoute = async (context) => {
  const parsed = await readJsonBody(context.request);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { supabase } = context.locals;
  if (!supabase) {
    return jsonResponse(503, { error: "not_configured" });
  }

  const { id } = context.params;
  if (id === undefined || !isUuid(id)) {
    return jsonResponse(404, { error: "not_found" });
  }

  const validation = validateScheduleInput(parsed.body);
  if (!validation.ok) {
    return jsonResponse(422, { errors: validation.errors });
  }

  const result = await saveSchedule(supabase, id, validation.value, readRemovalToken(parsed.body));
  if (result.ok) {
    return jsonResponse(200, { id: result.id });
  }
  if (result.error === "not_found") {
    return jsonResponse(404, { error: "not_found" });
  }
  // An approved schedule is final (S-08); nothing was stored.
  if (result.error === "schedule_approved") {
    return jsonResponse(409, { error: "schedule_approved" });
  }
  // The save would delete assignments with a cell or a person and nobody confirmed that very set; nothing was stored.
  if (result.error === "removal_unconfirmed") {
    const { removed, removalToken } = result;
    return jsonResponse(409, { error: "assignments_would_be_removed", removed, removalToken });
  }
  // A shift or an employee of the grid was removed after the form was loaded, so the body no longer fits the data.
  if (result.error === "unknown_reference") {
    return jsonResponse(422, { error: "unknown_reference" });
  }
  // The schedule is a version 2 or up, whose start date stays (S-12): answered like a field that does not validate.
  if (result.error === "period_locked") {
    return jsonResponse(422, { errors: { startDate: PERIOD_LOCKED_MESSAGE } });
  }
  return jsonResponse(500, { error: "failed" });
};

// Discards the draft of a new version (S-12) with everything it holds; no body. It is the only schedule that can be
// removed: the first version of a series and an approved one stay. Not idempotent: a draft that is gone is not found.
export const DELETE: APIRoute = async (context) => {
  const { supabase } = context.locals;
  if (!supabase) {
    return jsonResponse(503, { error: "not_configured" });
  }

  const { id } = context.params;
  if (id === undefined || !isUuid(id)) {
    return jsonResponse(404, { error: "not_found" });
  }

  const result = await discardScheduleVersion(supabase, id);
  if (result.ok) {
    return jsonResponse(200, { ok: true });
  }
  switch (result.error) {
    case "not_found":
      return jsonResponse(404, { error: result.error });
    case "schedule_approved":
    case "not_a_version":
      return jsonResponse(409, { error: result.error });
    default:
      return jsonResponse(500, { error: "failed" });
  }
};

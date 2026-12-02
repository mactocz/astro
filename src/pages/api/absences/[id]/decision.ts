import type { APIRoute } from "astro";
import { decideLeaveRequest } from "@/lib/absences";
import { jsonResponse, readJsonBody } from "@/lib/json-response";
import { isUuid } from "@/lib/postgrest";
import { parseLeaveDecision } from "@/lib/services/absence";

export const prerender = false;

// The decision about a leave request that waits (S-15); the body is `{ decision: "approved" | "rejected" }`. It is final,
// and the database function that writes it judges the rest: whether the request is there and still waits. Access is
// decided by the middleware gate (planner-only by default), so only planners get this far.
export const POST: APIRoute = async (context) => {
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

  // A body that is not an object has no decision either (`null` is the one that cannot be asked for it).
  const decision = parseLeaveDecision((parsed.body as { decision?: unknown } | null)?.decision);
  if (decision === undefined) {
    return jsonResponse(422, { error: "invalid_body" });
  }

  const result = await decideLeaveRequest(supabase, id, decision);
  if (result.ok) {
    return jsonResponse(200, { ok: true });
  }
  switch (result.error) {
    // No absence with this id: the employee may have withdrawn the request.
    case "not_found":
      return jsonResponse(404, { error: result.error });
    case "already_decided":
      return jsonResponse(409, { error: result.error });
    default:
      return jsonResponse(500, { error: "failed" });
  }
};

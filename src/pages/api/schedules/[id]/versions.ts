import type { APIRoute } from "astro";
import { jsonResponse } from "@/lib/json-response";
import { isUuid } from "@/lib/postgrest";
import { createScheduleVersion } from "@/lib/schedules";

export const prerender = false;

// Makes a new version of a schedule (S-12): a draft copy of the current approved one, made by the database. No body is
// read, because everything is copied from the schedule of the path. Access is decided by the middleware gate
// (planner-only by default), so only planners get this far.
export const POST: APIRoute = async (context) => {
  const { supabase } = context.locals;
  if (!supabase) {
    return jsonResponse(503, { error: "not_configured" });
  }

  const { id } = context.params;
  if (id === undefined || !isUuid(id)) {
    return jsonResponse(404, { error: "not_found" });
  }

  const result = await createScheduleVersion(supabase, id);
  if (result.ok) {
    return jsonResponse(201, { id: result.id });
  }
  switch (result.error) {
    case "not_found":
      return jsonResponse(404, { error: result.error });
    // The series has a draft already: its id lets the page open it, so asking twice ends in the same place.
    case "version_draft_exists":
      return jsonResponse(409, { error: result.error, id: result.id });
    // Not the current version of its series (any more), or a draft.
    case "schedule_changed":
      return jsonResponse(409, { error: result.error });
    default:
      return jsonResponse(500, { error: "failed" });
  }
};

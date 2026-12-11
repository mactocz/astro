import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { isUuid, logDatabaseError } from "@/lib/postgrest";
import { classifySaveFailure, compareCells, compareText, sortSchedules } from "@/lib/services/schedule";
import {
  classifyDiscardFailure,
  classifyVersionFailure,
  type DiscardFailureKind,
} from "@/lib/services/schedule-version";
import type { Schedule, ScheduleInput, ScheduleStatus, ScheduleSummary, ScheduleVersion } from "@/types";

// The only module that knows the table and column names of a schedule. Every function runs on the client it is given,
// i.e. on the signed-in user's session, so row-level security decides what is visible and writable. The list reads the
// view schedule_summaries (security invoker, so the policies of the tables under it apply), which holds one flat row per
// schedule with the number of its employees and the sum of its required counts already worked out by the database. It is
// read newest first and cut at SCHEDULE_LIST_LIMIT rows, so a long list never reaches the response limit of PostgREST,
// which would drop rows without a word.
const LIST_SELECT =
  "id, start_date, label, created_at, employee_count, total_required, status, approved_at, version, superseded";
// An approval is one row at most (its key is the schedule), so PostgREST embeds it as an object, or null for a draft.
const DETAIL_SELECT =
  "id, start_date, label, created_at, status, series_id, version, schedule_approvals(approved_at), schedule_staffing(shift_id, day_offset, required_count), schedule_employees(employee_id)";
// The columns have the names of the fields of ScheduleVersion.
const VERSION_SELECT = "id, version, status";

/** The most schedules the list shows; older ones are left out and the page says so. */
export const SCHEDULE_LIST_LIMIT = 100;

interface ScheduleSummaryRow {
  id: string;
  start_date: string;
  label: string | null;
  created_at: string;
  employee_count: number;
  total_required: number;
  status: ScheduleStatus;
  approved_at: string | null;
  version: number;
  superseded: boolean;
}

interface ScheduleRow {
  id: string;
  start_date: string;
  label: string | null;
  created_at: string;
  status: ScheduleStatus;
  series_id: string;
  version: number;
  schedule_approvals: { approved_at: string } | null;
  schedule_staffing: { shift_id: string; day_offset: number; required_count: number }[];
  schedule_employees: { employee_id: string }[];
}

type SaveFailure = "not_found" | "unknown_reference" | "schedule_approved" | "period_locked" | "failed";
// removal_unconfirmed carries the number of assignments the save would have removed and the token of that set, so it is a
// variant of its own.
interface RemovalUnconfirmed {
  ok: false;
  error: "removal_unconfirmed";
  removed: number;
  removalToken: string;
}
export type SaveScheduleResult = { ok: true; id: string } | { ok: false; error: SaveFailure } | RemovalUnconfirmed;
// version_draft_exists carries the id of the draft the series already has, so it is a variant of its own.
export type CreateScheduleVersionResult =
  | { ok: true; id: string }
  | { ok: false; error: "not_found" | "schedule_changed" | "failed" }
  | { ok: false; error: "version_draft_exists"; id: string };
export type DiscardScheduleVersionResult = { ok: true } | { ok: false; error: DiscardFailureKind };

function toSummaries(data: unknown): ScheduleSummary[] {
  return (data as ScheduleSummaryRow[]).map((row) => ({
    id: row.id,
    startDate: row.start_date,
    label: row.label,
    createdAt: row.created_at,
    employeeCount: row.employee_count,
    totalRequired: row.total_required,
    status: row.status,
    approvedAt: row.approved_at,
    version: row.version,
    superseded: row.superseded,
  }));
}

function toSchedules(data: unknown): Schedule[] {
  return (data as ScheduleRow[]).map((row) => ({
    id: row.id,
    startDate: row.start_date,
    label: row.label,
    createdAt: row.created_at,
    status: row.status,
    approvedAt: row.schedule_approvals?.approved_at ?? null,
    seriesId: row.series_id,
    version: row.version,
    staffing: row.schedule_staffing
      .map((cell) => ({ shiftId: cell.shift_id, dayOffset: cell.day_offset, requiredCount: cell.required_count }))
      .sort(compareCells),
    employeeIds: row.schedule_employees.map((person) => person.employee_id).sort(compareText),
  }));
}

function readFailure(action: string, error: PostgrestError): Error {
  logDatabaseError("schedules", action, error);
  return new Error(`Reading schedules failed (${action}).`);
}

function saveFailure(error: PostgrestError): { ok: false; error: SaveFailure } | RemovalUnconfirmed {
  // What the code, the details and the hint of the error mean is decided by classifySaveFailure; only a failure it does
  // not know is logged.
  const failure = classifySaveFailure(error.code, error.details, error.hint);
  switch (failure.kind) {
    case "not_found":
      return { ok: false, error: "not_found" };
    case "unknown_reference":
      return { ok: false, error: "unknown_reference" };
    case "removal_unconfirmed":
      return { ok: false, error: "removal_unconfirmed", removed: failure.removed, removalToken: failure.token };
    case "schedule_approved":
      return { ok: false, error: "schedule_approved" };
    case "period_locked":
      return { ok: false, error: "period_locked" };
    case "failed":
      logDatabaseError("schedules", "save", error);
      return { ok: false, error: "failed" };
  }
}

/**
 * The newest schedules the session may see (at most `SCHEDULE_LIST_LIMIT`) with their number of employees and their
 * total required staffing, ordered by `sortSchedules`; `truncated` is true when older ones were left out. Throws when the
 * database fails.
 */
export async function listSchedules(
  supabase: SupabaseClient,
): Promise<{ schedules: ScheduleSummary[]; truncated: boolean }> {
  // One row more than the limit tells whether there is anything beyond it.
  const response = await supabase
    .from("schedule_summaries")
    .select(LIST_SELECT)
    .order("start_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(SCHEDULE_LIST_LIMIT + 1);
  if (response.error) {
    throw readFailure("list", response.error);
  }
  const summaries = toSummaries(response.data);
  return {
    schedules: sortSchedules(summaries.slice(0, SCHEDULE_LIST_LIMIT)),
    truncated: summaries.length > SCHEDULE_LIST_LIMIT,
  };
}

/**
 * The schedule with its grid and its employees, or null when there is none visible with this id (also for an id that is
 * not a UUID). Throws when the database fails.
 */
export async function getSchedule(supabase: SupabaseClient, id: string): Promise<Schedule | null> {
  if (!isUuid(id)) {
    return null;
  }
  const response = await supabase.from("schedules").select(DETAIL_SELECT).eq("id", id);
  if (response.error) {
    throw readFailure("get", response.error);
  }
  return toSchedules(response.data).at(0) ?? null;
}

/**
 * True when the session sees the schedule and it is approved; false for a draft, for a missing or hidden one and for an
 * id that is not a UUID. Tells why a write was refused or touched no row. Throws when the database fails.
 */
export async function isScheduleApproved(supabase: SupabaseClient, id: string): Promise<boolean> {
  if (!isUuid(id)) {
    return false;
  }
  const response = await supabase.from("schedules").select("id").eq("id", id).eq("status", "approved");
  if (response.error) {
    throw readFailure("status", response.error);
  }
  return response.data.length > 0;
}

/**
 * Stores a schedule (the input is already validated and normalised) in one transaction through the `save_schedule`
 * function: a new one for an `id` of null, otherwise it changes the date and the label of that schedule and brings its
 * grid and its employees to the input, keeping the assignments of every cell and person that stays. `not_found` when no
 * schedule is visible with this id (missing, or hidden by RLS); `unknown_reference` when a shift or an employee of the
 * input does not exist; `removal_unconfirmed`, with the number of assignments concerned and the token of that set, when
 * the save would remove a cell or a person that has assignments and `removalToken` is not that token (it is meant for the
 * second attempt, after the planner was told that number; a set that has changed since is refused again, with its own
 * number and token); `schedule_approved` when the schedule is approved and so locked; `period_locked` when the input moves
 * the start date of a version 2 and up. Either way nothing is stored.
 */
export async function saveSchedule(
  supabase: SupabaseClient,
  id: string | null,
  input: ScheduleInput,
  removalToken: string | null = null,
): Promise<SaveScheduleResult> {
  if (id !== null && !isUuid(id)) {
    return { ok: false, error: "not_found" };
  }
  // The function has no default arguments, so all six are always sent, the schedule id too (null creates).
  const response = await supabase.rpc("save_schedule", {
    p_schedule_id: id,
    p_start_date: input.startDate,
    p_label: input.label,
    p_staffing: input.staffing.map(({ shiftId, dayOffset, requiredCount }) => ({ shiftId, dayOffset, requiredCount })),
    p_employee_ids: input.employeeIds,
    p_removal_token: removalToken,
  });
  if (response.error) {
    return saveFailure(response.error);
  }
  // A function that returns a single uuid answers with a JSON string.
  const savedId: unknown = response.data;
  return typeof savedId === "string" ? { ok: true, id: savedId } : { ok: false, error: "failed" };
}

/**
 * The versions of a series that the session sees, by number; an empty list for an id that is not a UUID (no query is
 * made). Throws when the database fails.
 */
export async function listScheduleVersions(supabase: SupabaseClient, seriesId: string): Promise<ScheduleVersion[]> {
  if (!isUuid(seriesId)) {
    return [];
  }
  const response = await supabase.from("schedules").select(VERSION_SELECT).eq("series_id", seriesId).order("version");
  if (response.error) {
    throw readFailure("versions", response.error);
  }
  return response.data;
}

/**
 * Makes the next version of a schedule through `create_schedule_version`: a draft copy of it, whose id comes back.
 * `not_found` when there is no such schedule; `schedule_changed` when it is not the current version of its series (a draft
 * is not one either); `version_draft_exists`, with the id of that draft, when the series has a draft already. Either way
 * nothing is stored.
 */
export async function createScheduleVersion(
  supabase: SupabaseClient,
  id: string,
): Promise<CreateScheduleVersionResult> {
  if (!isUuid(id)) {
    return { ok: false, error: "not_found" };
  }
  const response = await supabase.rpc("create_schedule_version", { p_schedule_id: id });
  if (response.error) {
    const failure = classifyVersionFailure(response.error.code, response.error.details);
    if (failure.kind === "version_draft_exists") {
      return { ok: false, error: failure.kind, id: failure.id };
    }
    if (failure.kind === "failed") {
      logDatabaseError("schedules", "create version", response.error);
    }
    return { ok: false, error: failure.kind };
  }
  const draftId: unknown = response.data;
  return typeof draftId === "string" ? { ok: true, id: draftId } : { ok: false, error: "failed" };
}

/**
 * Drops the draft of a new version with everything it holds through `discard_schedule_version`. `not_found` when there is
 * no such schedule (any more); `schedule_approved` when it is approved; `not_a_version` for the first version of a series,
 * which stays. Either way nothing is removed.
 */
export async function discardScheduleVersion(
  supabase: SupabaseClient,
  id: string,
): Promise<DiscardScheduleVersionResult> {
  if (!isUuid(id)) {
    return { ok: false, error: "not_found" };
  }
  const response = await supabase.rpc("discard_schedule_version", { p_schedule_id: id });
  if (!response.error) {
    return { ok: true };
  }
  const { kind } = classifyDiscardFailure(response.error.code);
  if (kind === "failed") {
    logDatabaseError("schedules", "discard version", response.error);
  }
  return { ok: false, error: kind };
}

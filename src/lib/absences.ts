import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { assertExactCount, isUuid, logDatabaseError } from "@/lib/postgrest";
import { PENDING_REQUEST, sortAbsences } from "@/lib/services/absence";
import type { Absence, AbsenceInput, AbsenceReporter, AbsenceStatus, AbsenceType, LeaveDecision } from "@/types";

// The only module that knows the table and column names of the absences and the function that decides about a leave
// request, and it holds no business rule. Every function runs on the client it is given, i.e. on the signed-in user's
// session, so row-level security decides what is visible and writable: everything for a planner, and for an employee their
// own rows only, within the limits of the database. A session may write only `employee_id`, `type`, `start_date` and
// `end_date` on an insert and `type`, `start_date` and `end_date` on an update: `status` and `reported_by` are never sent
// (no session has a grant on either; the database sets who the caller is, and the status of a new row: `approved`, except
// `requested` for a vacation of an employee, which is a leave request), and the person of an absence does not change. The
// one later change of a status is the decision of the planner about such a request, which the database function
// `decide_leave_request` writes (`decideLeaveRequest`).
const TABLE = "absences";
const COLUMNS = "id, employee_id, type, status, reported_by, start_date, end_date, created_at";
// The most rows PostgREST answers with (`max_rows` in supabase/config.toml). It cuts a longer answer off without saying so,
// so a read that reaches this many rows may be a truncated one and is refused: whoever judges the absences (the rules and
// the norm) would otherwise judge an incomplete set. It is the second guard of such a read: the first one asks the database
// for the exact number of rows (`assertCompleteRead`), which holds whatever `max_rows` the hosted project has.
const READ_LIMIT = 1000;
/** The most absences the list page shows; one more row is read to tell whether there are more, and the page says so. */
export const ABSENCE_LIST_LIMIT = 500;
// The only foreign key an insert can break is the one to the employee.
const FOREIGN_KEY_VIOLATION = "23503";
// The trigger absences_limit_employee_reports refuses a report of an employee who already holds the most there may be.
const REPORT_LIMIT_REACHED = "PT429";
// The triggers that run absences_keep_leave_requests refuse the planner a change of the type or the days of a leave
// request, waiting or decided, and its removal.
const REQUEST_LOCKED = "PT409";
// What decide_leave_request raises for an id that no absence has, and for an absence that is no request that waits.
const DECISION_NOT_FOUND = "PT404";
const ALREADY_DECIDED = "PT409";

interface AbsenceRow {
  id: string;
  employee_id: string;
  type: AbsenceType;
  status: AbsenceStatus;
  reported_by: AbsenceReporter;
  start_date: string;
  end_date: string;
  created_at: string;
}

type WriteResult<Failure extends string> = { ok: true; absence: Absence } | { ok: false; error: Failure };
export type CreateAbsenceResult = WriteResult<"unknown_reference" | "limit_reached" | "failed">;
export type UpdateAbsenceResult = WriteResult<"not_found" | "request_locked" | "failed">;
export type DeleteAbsenceResult = { ok: true } | { ok: false; error: "not_found" | "request_locked" | "failed" };
export type DecideLeaveRequestResult = { ok: true } | { ok: false; error: "not_found" | "already_decided" | "failed" };
export type RemoveOwnAbsenceResult = { ok: true } | { ok: false; error: "not_removable" | "failed" };

function toAbsences(data: unknown): Absence[] {
  return (data as AbsenceRow[]).map((row) => ({
    id: row.id,
    employeeId: row.employee_id,
    type: row.type,
    status: row.status,
    reportedBy: row.reported_by,
    startDate: row.start_date,
    endDate: row.end_date,
    createdAt: row.created_at,
  }));
}

// The columns of a new absence. No status and no reporter: the database sets both.
function toInsertRow(input: AbsenceInput) {
  return {
    employee_id: input.employeeId,
    type: input.type,
    start_date: input.startDate,
    end_date: input.endDate,
  };
}

// The columns of a corrected absence: the person and the status are not among them, no session has a grant on either.
function toUpdateRow(input: Pick<AbsenceInput, "type" | "startDate" | "endDate">) {
  return {
    type: input.type,
    start_date: input.startDate,
    end_date: input.endDate,
  };
}

function readFailure(action: string, error: PostgrestError): Error {
  logDatabaseError("absences", action, error);
  return new Error(`Reading absences failed (${action}).`);
}

function writeFailure(action: string, error: PostgrestError): { ok: false; error: "failed" } {
  logDatabaseError("absences", action, error);
  return { ok: false, error: "failed" };
}

// The rows of a list read as absences, latest start first. An answer as long as the read limit may have been cut off, so it
// is an error and not a short list.
function toSortedAbsences(absences: Absence[], action: string): Absence[] {
  if (absences.length >= READ_LIMIT) {
    throw new Error(`Reading absences failed (${action}): the answer reached the read limit of ${READ_LIMIT} rows.`);
  }
  return sortAbsences(absences);
}

/** `assertExactCount` for a read of absences: throws when the answer is not complete. */
export function assertCompleteRead(rowCount: number, exactCount: number | null, action: string): void {
  assertExactCount("absences", rowCount, exactCount, action);
}

/**
 * The newest absences the session may see (at most `limit`, the latest start first, then `id`; the database orders and cuts
 * them) in the order of `sortAbsences`, and `truncated`, true when more exist than were returned (one row beyond the limit is
 * read, and the database counts the rows, to tell). With `endingFrom` (`YYYY-MM-DD`) only the absences that end on or after that day are read: those that are
 * over by then are left out, which is the page's default view of the last twelve months. With `employeeId` only those of
 * that person are read (row-level security still decides what the session sees). With `pendingRequestsOnly` only the leave
 * requests that wait for a decision are read, in the same order and with the same limit. Throws when the database fails,
 * and a RangeError for a `limit` that is not a whole number from 1 up to below the read limit of 1000 rows, as the answer
 * would be cut off silently beyond it.
 */
export async function listAbsencesPage(
  supabase: SupabaseClient,
  {
    endingFrom,
    employeeId,
    pendingRequestsOnly = false,
    limit = ABSENCE_LIST_LIMIT,
  }: { endingFrom?: string; employeeId?: string; pendingRequestsOnly?: boolean; limit?: number } = {},
): Promise<{ absences: Absence[]; truncated: boolean }> {
  if (!Number.isInteger(limit) || limit < 1 || limit >= READ_LIMIT) {
    throw new RangeError(`The limit must be a whole number from 1 to ${READ_LIMIT - 1}, got ${limit}`);
  }
  let query = supabase.from(TABLE).select(COLUMNS, { count: "exact" });
  if (endingFrom !== undefined) {
    query = query.gte("end_date", endingFrom);
  }
  if (employeeId !== undefined) {
    query = query.eq("employee_id", employeeId);
  }
  if (pendingRequestsOnly) {
    query = query.eq("type", PENDING_REQUEST.type).eq("status", PENDING_REQUEST.status);
  }
  // One row more than the limit tells whether there is anything beyond it.
  const { data, error, count } = await query
    .order("start_date", { ascending: false })
    .order("id", { ascending: true })
    .limit(limit + 1);
  if (error) {
    throw readFailure("list", error);
  }
  const absences = toAbsences(data);
  const returned = absences.slice(0, limit);
  // The exact count catches what the extra row cannot: a server whose `max_rows` is below the limit cuts the answer off
  // before that row.
  return {
    absences: sortAbsences(returned),
    truncated: absences.length > limit || (count ?? 0) > returned.length,
  };
}

/**
 * How many leave requests that wait for a decision the session may see, whatever their days. The database counts them and
 * returns no row. Throws when the database fails and when it gives no count, because a missing count must not pass for no
 * request.
 */
export async function countPendingRequests(supabase: SupabaseClient): Promise<number> {
  const { error, count } = await supabase
    .from(TABLE)
    .select("id", { count: "exact", head: true })
    .eq("type", PENDING_REQUEST.type)
    .eq("status", PENDING_REQUEST.status);
  if (error) {
    throw readFailure("count_requests", error);
  }
  // NaN is what supabase-js reads from an answer with `*` in the place of the number.
  if (count === null || !Number.isInteger(count)) {
    throw new Error("Reading absences failed (count_requests): the database gave no exact count.");
  }
  return count;
}

/**
 * Every absence the session may see that shares a day with the days `from` to `to` (`YYYY-MM-DD`, both included): it starts
 * on or before `to` and ends on or after `from`. These are the absences of every employee, so the caller keeps those of
 * the people it needs (`absencesOfRoster`). Ordered by `sortAbsences`. Throws when the database fails, when the answer is
 * shorter than the exact count the database gives with it (`assertCompleteRead`), and when the answer is as long as the read
 * limit of 1000 rows, because it may then be cut off.
 */
export async function listAbsencesOverlapping(supabase: SupabaseClient, from: string, to: string): Promise<Absence[]> {
  const { data, error, count } = await supabase
    .from(TABLE)
    .select(COLUMNS, { count: "exact" })
    .lte("start_date", to)
    .gte("end_date", from);
  if (error) {
    throw readFailure("overlapping", error);
  }
  const absences = toAbsences(data);
  assertCompleteRead(absences.length, count, "overlapping");
  return toSortedAbsences(absences, "overlapping");
}

/** The absence, or null when there is none visible with this id (also for an id that is not a UUID). */
export async function getAbsence(supabase: SupabaseClient, id: string): Promise<Absence | null> {
  if (!isUuid(id)) {
    return null;
  }
  const { data, error } = await supabase.from(TABLE).select(COLUMNS).eq("id", id);
  if (error) {
    throw readFailure("get", error);
  }
  return toAbsences(data).at(0) ?? null;
}

/**
 * Stores a new absence (the input is already validated and normalised) and returns the stored row, which is `approved`,
 * except for a vacation of an employee's session: that one is a leave request and comes back as `requested`.
 * `unknown_reference` when no employee has the id of the input, and `limit_reached` when the session is an employee's and
 * the person already holds the most reports, or for a vacation the most requests, that have not ended.
 */
export async function createAbsence(supabase: SupabaseClient, input: AbsenceInput): Promise<CreateAbsenceResult> {
  const { data, error } = await supabase.from(TABLE).insert(toInsertRow(input)).select(COLUMNS);
  if (error) {
    if (error.code === FOREIGN_KEY_VIOLATION) {
      return { ok: false, error: "unknown_reference" };
    }
    // A refusal the caller words for the person, not a failure of the database.
    return error.code === REPORT_LIMIT_REACHED ? { ok: false, error: "limit_reached" } : writeFailure("create", error);
  }
  const absence = toAbsences(data).at(0);
  return absence ? { ok: true, absence } : { ok: false, error: "failed" };
}

/**
 * Changes the type and the two days of an absence and returns the stored row. The person and the status stay as they are
 * (the database gives a session no grant on either), so an `employeeId` in the input is ignored: moving an absence to
 * somebody else is removing it and adding another. `not_found` when no row is visible with this id (missing, or hidden by
 * RLS). `request_locked` when the row is a leave request, waiting or decided, and the change would give it another type or
 * other days, which the database refuses.
 */
export async function updateAbsence(
  supabase: SupabaseClient,
  id: string,
  input: Pick<AbsenceInput, "type" | "startDate" | "endDate">,
): Promise<UpdateAbsenceResult> {
  if (!isUuid(id)) {
    return { ok: false, error: "not_found" };
  }
  // The rows come back with the write: an update of a row that RLS hides, like one of a row that does not exist, changes
  // nothing and still answers without an error, so the returned rows are what tells the two outcomes from a change.
  const { data, error } = await supabase.from(TABLE).update(toUpdateRow(input)).eq("id", id).select(COLUMNS);
  if (error) {
    // A refusal the caller words for the person, not a failure of the database.
    return error.code === REQUEST_LOCKED ? { ok: false, error: "request_locked" } : writeFailure("update", error);
  }
  const absence = toAbsences(data).at(0);
  return absence ? { ok: true, absence } : { ok: false, error: "not_found" };
}

/**
 * Removes the absence. `not_found` when no row is visible with this id (missing, or hidden by RLS), so nothing was
 * removed. `request_locked` when the row is a leave request, waiting or decided, which the database lets no planner
 * remove.
 */
export async function deleteAbsence(supabase: SupabaseClient, id: string): Promise<DeleteAbsenceResult> {
  if (!isUuid(id)) {
    return { ok: false, error: "not_found" };
  }
  // As with the update, the deleted rows come back: a delete that RLS turns into a no-op answers without an error too.
  const { data, error } = await supabase.from(TABLE).delete().eq("id", id).select("id");
  if (error) {
    // A refusal the caller words for the person, not a failure of the database.
    return error.code === REQUEST_LOCKED ? { ok: false, error: "request_locked" } : writeFailure("delete", error);
  }
  return Array.isArray(data) && data.length > 0 ? { ok: true } : { ok: false, error: "not_found" };
}

/**
 * Stores the decision of the planner about a leave request that waits: its status becomes `decision` and nothing else of
 * the row changes. `not_found` when there is no absence with this id (the employee may have withdrawn the request; an id
 * that is not a UUID is no row at all and is not asked about), and `already_decided` when the absence is no request that
 * waits. The database lets only a planner decide.
 */
export async function decideLeaveRequest(
  supabase: SupabaseClient,
  id: string,
  decision: LeaveDecision,
): Promise<DecideLeaveRequestResult> {
  if (!isUuid(id)) {
    return { ok: false, error: "not_found" };
  }
  const { error } = await supabase.rpc("decide_leave_request", { p_absence_id: id, p_decision: decision });
  if (!error) {
    return { ok: true };
  }
  // Refusals the caller words for the person, not failures of the database.
  switch (error.code) {
    case DECISION_NOT_FOUND:
      return { ok: false, error: "not_found" };
    case ALREADY_DECIDED:
      return { ok: false, error: "already_decided" };
    default:
      return writeFailure("decide", error);
  }
}

/**
 * An employee's removal of an absence of their own. `ok` when the row was removed, and also when the session does not see
 * one with this id (it is gone already, or it is somebody else's; an id that is not a UUID is no row at all).
 * `not_removable` when the session still sees the row after the attempt: the database lets an employee remove only a report
 * of their own that does not start before today.
 */
export async function removeOwnAbsence(supabase: SupabaseClient, id: string): Promise<RemoveOwnAbsenceResult> {
  if (!isUuid(id)) {
    return { ok: true };
  }
  const removed = await supabase.from(TABLE).delete().eq("id", id).select("id");
  if (removed.error) {
    return writeFailure("remove_own", removed.error);
  }
  if (Array.isArray(removed.data) && removed.data.length > 0) {
    return { ok: true };
  }
  // A delete that the policies turn into a no-op answers without an error, so a read tells whether the row is still there.
  const left = await supabase.from(TABLE).select("id").eq("id", id);
  if (left.error) {
    return writeFailure("remove_own_check", left.error);
  }
  return left.data.length > 0 ? { ok: false, error: "not_removable" } : { ok: true };
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { assertExactCount, logDatabaseError } from "@/lib/postgrest";
import type { MyScheduleRow } from "@/types";

// The only module that knows the function my_schedule and its columns, and it holds no business rule. It runs on the
// client it is given, i.e. on the signed-in user's session: the function gives an employee their own rows and anyone
// else signed in none.

// The most rows PostgREST answers with (`max_rows` in supabase/config.toml). It cuts a longer answer off without saying
// so, so a read that reaches this many rows may be a truncated one and is refused: the employee would otherwise be shown
// a schedule with shifts missing. It is the second guard; the first one is the exact number of rows.
const READ_LIMIT = 1000;

interface FunctionRow {
  schedule_id: string;
  start_date: string;
  approved_at: string;
  day_offset: number | null;
  shift_name: string | null;
  start_minute: number | null;
  end_minute: number | null;
  // Absent from the function as it was before the versions, i.e. when the code runs ahead of its migration.
  changed?: boolean;
  on_roster?: boolean;
}

/**
 * The rows of the caller's own approved schedules that start on `since` (`YYYY-MM-DD`) or later, of each series the
 * current version only, in no particular order (`buildMyWeeks` puts them in order). Throws when the database fails, when
 * the answer is shorter than the exact count the database gives with it, and when the answer is as long as the read limit
 * of 1000 rows, because it may then be cut off.
 */
export async function listMySchedule(supabase: SupabaseClient, since: string): Promise<MyScheduleRow[]> {
  const response = await supabase.rpc("my_schedule", { p_since: since }, { count: "exact" });
  if (response.error) {
    logDatabaseError("my_schedule", "list", response.error);
    throw new Error("Reading my_schedule failed (list).");
  }
  const rows = response.data as FunctionRow[];
  assertExactCount("my_schedule", rows.length, response.count, "list");
  if (rows.length >= READ_LIMIT) {
    throw new Error(`Reading my_schedule failed (list): the answer reached the read limit of ${READ_LIMIT} rows.`);
  }
  return rows.map((row) => ({
    scheduleId: row.schedule_id,
    startDate: row.start_date,
    approvedAt: row.approved_at,
    dayOffset: row.day_offset,
    shiftName: row.shift_name,
    startMinute: row.start_minute,
    endMinute: row.end_minute,
    // A function without these columns is the one from before the versions: nothing is changed and nobody is off the
    // roster. Reading a missing on_roster as false would tell everyone that the new version leaves them out.
    changed: row.changed === true,
    onRoster: row.on_roster !== false,
  }));
}

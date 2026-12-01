import { describe, expect, it } from "vitest";
import {
  COLLISION_SCHEDULES_LIMIT,
  findApprovedCollisions,
  selectCollisionCandidates,
  type ApprovedScheduleShifts,
} from "@/lib/services/approved-collisions";
import { addDays } from "@/lib/services/schedule";
import { expectDeterministic, seededShuffle } from "@/lib/testing/determinism";
import { localDateMethodsCalledBy } from "@/lib/testing/local-time";
import type { Absence, AbsenceReporter, AbsenceStatus, ScheduleSummary } from "@/types";

// A Tuesday.
const TODAY = "2026-12-01";
// The week that started the day before: it goes on.
const START = "2026-11-30";
// A week whose sixth day after the start was yesterday.
const ENDED_START = "2026-11-24";
const SEEDS = [1, 2, 3, 4, 5, 6];

const ANNA = "anna";
const PIOTR = "piotr";

const SHIFTS: ApprovedScheduleShifts["shifts"] = [
  { shiftId: "morning", startMinute: 360, endMinute: 840 },
  // Ends at midnight exactly.
  { shiftId: "evening", startMinute: 960, endMinute: 0 },
  { shiftId: "night", startMinute: 1320, endMinute: 360 },
];

type ShiftId = "morning" | "evening" | "night" | "unknown";

// A schedule from what its people work: [shift, day offset, person].
function schedule(
  scheduleId: string,
  startDate: string,
  assignments: readonly [ShiftId, number, string?][],
): ApprovedScheduleShifts {
  return {
    scheduleId,
    startDate,
    shifts: SHIFTS,
    assignments: assignments.map(([shiftId, dayOffset, employeeId = ANNA]) => ({ shiftId, dayOffset, employeeId })),
  };
}

function absence(
  id: string,
  startDate: string,
  endDate: string = startDate,
  { status = "approved", employeeId = ANNA, reportedBy = "planner" }: Partial<Absence> = {},
): Absence {
  return {
    id,
    employeeId,
    type: "sick_leave",
    status,
    reportedBy,
    startDate,
    endDate,
    createdAt: "2026-11-01T10:00:00.000Z",
  };
}

// The day `offset` days after the start of the week.
const day = (offset: number): string => addDays(START, offset);

const collidingIds = (absences: Absence[], schedules: ApprovedScheduleShifts[], today = TODAY): string[] =>
  Object.keys(findApprovedCollisions(absences, schedules, today));

describe("findApprovedCollisions", () => {
  it("names the schedule that has a shift of the person on a day of the absence", () => {
    const week = schedule("s1", START, [["morning", 2]]);

    expect(findApprovedCollisions([absence("a", day(2))], [week], TODAY)).toStrictEqual({
      a: [{ scheduleId: "s1", startDate: START }],
    });
  });

  it.each<AbsenceReporter>(["planner", "employee"])("counts an approved absence entered by the %s", (reportedBy) => {
    const week = schedule("s1", START, [["morning", 2]]);

    expect(collidingIds([absence("a", day(2), day(2), { reportedBy })], [week])).toStrictEqual(["a"]);
  });

  it.each<AbsenceStatus>(["requested", "rejected"])("leaves out a %s absence", (status) => {
    const week = schedule("s1", START, [["morning", 2]]);

    expect(findApprovedCollisions([absence("a", day(2), day(2), { status })], [week], TODAY)).toStrictEqual({});
  });

  it("finds nothing on days without a shift of the person", () => {
    const week = schedule("s1", START, [
      ["morning", 1],
      ["morning", 5],
      ["morning", 3, PIOTR],
    ]);

    expect(collidingIds([absence("a", day(2), day(4)), absence("b", day(6), day(9))], [week])).toStrictEqual([]);
  });

  it("looks at the assignments of the person of the absence only", () => {
    const week = schedule("s1", START, [["morning", 2, PIOTR]]);
    const absences = [absence("a", day(2)), absence("p", day(2), day(2), { employeeId: PIOTR })];

    expect(collidingIds(absences, [week])).toStrictEqual(["p"]);
  });

  it("counts a night shift that runs into the first day of the absence", () => {
    const week = schedule("s1", START, [["night", 1]]);

    expect(collidingIds([absence("a", day(2), day(3))], [week])).toStrictEqual(["a"]);
  });

  it("counts a night shift of the last day against an absence that starts the day after the week", () => {
    const week = schedule("s1", START, [["night", 6]]);

    expect(collidingIds([absence("a", day(7))], [week])).toStrictEqual(["a"]);
  });

  it("does not count a shift that ends at midnight as the absence starts", () => {
    const week = schedule("s1", START, [["evening", 1]]);

    expect(collidingIds([absence("a", day(2))], [week])).toStrictEqual([]);
    expect(collidingIds([absence("b", day(1))], [week])).toStrictEqual(["b"]);
  });

  it("does not count a shift that starts after the absence ends", () => {
    const week = schedule("s1", START, [["morning", 2]]);

    expect(collidingIds([absence("a", addDays(START, -3), day(1))], [week])).toStrictEqual([]);
  });

  it("leaves out an assignment to a shift the approval has no copy of", () => {
    const week = schedule("s1", START, [["unknown", 2]]);

    expect(collidingIds([absence("a", day(2))], [week])).toStrictEqual([]);
  });

  it("keeps a schedule until its sixth day after the start has passed", () => {
    const week = schedule("s1", START, [["morning", 0]]);

    expect(collidingIds([absence("a", day(0))], [week], day(6))).toStrictEqual(["a"]);
    expect(collidingIds([absence("a", day(0))], [week], day(7))).toStrictEqual([]);
  });

  it("leaves out a schedule that ended yesterday without a night shift on its last day", () => {
    const week = schedule("s1", ENDED_START, [
      ["morning", 6],
      // A night shift earlier in the week, and one of somebody else on the last day, keep nothing going.
      ["night", 5],
      ["night", 6, PIOTR],
    ]);

    expect(collidingIds([absence("a", addDays(ENDED_START, 6))], [week])).toStrictEqual([]);
  });

  it("keeps a schedule that ended yesterday but for a night shift of the person on its last day", () => {
    const week = schedule("s1", ENDED_START, [
      ["morning", 2],
      ["night", 6],
    ]);

    // Every shift of the person in it counts while it goes on, also one of an earlier day.
    expect(collidingIds([absence("a", TODAY), absence("b", addDays(ENDED_START, 2))], [week])).toStrictEqual([
      "a",
      "b",
    ]);
    expect(collidingIds([absence("a", TODAY)], [week], addDays(TODAY, 1))).toStrictEqual([]);
  });

  it("lists every schedule that collides, by start date and then id", () => {
    const schedules = [
      schedule("s3", day(7), [["morning", 0]]),
      schedule("s2", START, [["morning", 6]]),
      schedule("s1", START, [["morning", 6]]),
      schedule("s0", START, [["morning", 1]]),
    ];

    expect(findApprovedCollisions([absence("a", day(6), day(7))], schedules, TODAY)).toStrictEqual({
      a: [
        { scheduleId: "s1", startDate: START },
        { scheduleId: "s2", startDate: START },
        { scheduleId: "s3", startDate: day(7) },
      ],
    });
  });

  it("gives the same result whatever the order of the input, which it leaves as it was", () => {
    const absences = [absence("b", day(2)), absence("a", day(2), day(8)), absence("c", day(4))];
    const schedules = [
      schedule("s2", day(7), [
        ["morning", 1],
        ["night", 0],
      ]),
      schedule("s1", START, [
        ["morning", 2],
        ["night", 4],
        ["morning", 3, PIOTR],
      ]),
    ];
    const input = { absences, schedules };
    const copy = structuredClone(input);

    const result = expectDeterministic(
      (value) => findApprovedCollisions(value.absences, value.schedules, TODAY),
      input,
      {
        variants: SEEDS.map((seed) => ({
          absences: seededShuffle(absences, seed),
          schedules: seededShuffle(
            schedules.map((week) => ({
              ...week,
              assignments: seededShuffle(week.assignments, seed),
              shifts: seededShuffle(week.shifts, seed),
            })),
            seed,
          ),
        })),
      },
    );

    expect(Object.keys(result)).toStrictEqual(["a", "b", "c"]);
    expect(result.a.map(({ scheduleId }) => scheduleId)).toStrictEqual(["s1", "s2"]);
    expect(input).toStrictEqual(copy);
  });

  it("reads no local time", () => {
    const week = schedule("s1", START, [["night", 6]]);

    expect(localDateMethodsCalledBy(() => findApprovedCollisions([absence("a", day(7))], [week], TODAY))).toStrictEqual(
      [],
    );
  });
});

type Listed = Pick<ScheduleSummary, "id" | "startDate" | "status" | "superseded">;

const listed = (id: string, startDate: string, changes: Partial<Listed> = {}): Listed => ({
  id,
  startDate,
  status: "approved",
  superseded: false,
  ...changes,
});

// The ids of the schedules to read, or null when the collisions are not checked.
function candidatesOf(
  schedules: Listed[],
  absences: Absence[],
  { truncated = false, today = TODAY }: { truncated?: boolean; today?: string } = {},
): string[] | null {
  const selection = selectCollisionCandidates({ schedules, truncated }, absences, today);
  return selection.checked ? selection.candidates.map(({ id }) => id) : null;
}

// One absence that meets every week from the ones that started a week ago on.
const LONG = absence("long", addDays(TODAY, -30), addDays(TODAY, 300));

describe("selectCollisionCandidates", () => {
  it("takes an approved schedule that no newer version supersedes", () => {
    const schedules = [
      listed("current", START),
      listed("draft", START, { status: "draft" }),
      listed("superseded", START, { superseded: true }),
    ];

    expect(candidatesOf(schedules, [LONG])).toStrictEqual(["current"]);
  });

  it("takes no schedule that started more than seven days ago", () => {
    const schedules = [listed("week-ago", addDays(TODAY, -7)), listed("older", addDays(TODAY, -8))];

    expect(candidatesOf(schedules, [LONG])).toStrictEqual(["week-ago"]);
  });

  it.each<{ label: string; startDate: string; endDate: string; taken: boolean }>([
    { label: "ends the day before the week", startDate: day(-3), endDate: day(-1), taken: false },
    { label: "ends on the first day", startDate: day(-3), endDate: day(0), taken: true },
    { label: "lies within the week", startDate: day(2), endDate: day(3), taken: true },
    { label: "starts on the seventh day after the start", startDate: day(7), endDate: day(9), taken: true },
    { label: "starts a day later", startDate: day(8), endDate: day(9), taken: false },
  ])("takes the schedule for an absence that $label: $taken", ({ startDate, endDate, taken }) => {
    expect(candidatesOf([listed("s1", START)], [absence("a", startDate, endDate)])).toStrictEqual(taken ? ["s1"] : []);
  });

  it.each<AbsenceStatus>(["requested", "rejected"])("takes no schedule for a %s absence", (status) => {
    expect(candidatesOf([listed("s1", START)], [absence("a", day(1), day(1), { status })])).toStrictEqual([]);
  });

  it("gives them by start date and then id, whatever the order of the list", () => {
    const schedules = [listed("s3", day(7)), listed("s2", START), listed("s1", START)];

    const result = expectDeterministic((value: Listed[]) => candidatesOf(value, [LONG]), schedules, {
      variants: SEEDS.map((seed) => seededShuffle(schedules, seed)),
    });

    expect(result).toStrictEqual(["s1", "s2", "s3"]);
  });

  it("checks as many schedules as the limit and no more", () => {
    const schedules = Array.from({ length: COLLISION_SCHEDULES_LIMIT + 1 }, (_unused, index) =>
      listed(`s${String(index).padStart(2, "0")}`, addDays(START, index)),
    );

    expect(COLLISION_SCHEDULES_LIMIT).toBe(15);
    expect(candidatesOf(schedules.slice(0, COLLISION_SCHEDULES_LIMIT), [LONG])).toHaveLength(COLLISION_SCHEDULES_LIMIT);
    expect(candidatesOf(schedules, [LONG])).toBeNull();
    // Only the schedules that would be read count.
    expect(candidatesOf([...schedules.slice(1), listed("draft", START, { status: "draft" })], [LONG])).toHaveLength(
      COLLISION_SCHEDULES_LIMIT,
    );
  });

  it.each<{ label: string; oldest: string; checked: boolean }>([
    { label: "eight days ago", oldest: addDays(TODAY, -8), checked: true },
    { label: "seven days ago", oldest: addDays(TODAY, -7), checked: false },
    { label: "this week", oldest: START, checked: false },
  ])("checks a cut-off list whose oldest schedule started $label: $checked", ({ oldest, checked }) => {
    const schedules = [listed("new", day(14)), listed("old", oldest)];

    expect(candidatesOf(schedules, [LONG], { truncated: true }) !== null).toBe(checked);
    expect(candidatesOf(schedules, [LONG])).not.toBeNull();
  });

  it("has nothing to check without an approved absence, even when the list is cut off", () => {
    const schedules = [listed("new", day(14)), listed("old", START)];
    const requested = absence("r", day(1), day(1), { status: "requested" });

    expect(candidatesOf(schedules, [], { truncated: true })).toStrictEqual([]);
    expect(candidatesOf(schedules, [requested], { truncated: true })).toStrictEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/services/schedule";
import {
  findVacationImpact,
  formatImpactStaffing,
  IMPACT_SCHEDULES_LIMIT,
  impactAbsenceWindow,
  impactScheduleWindow,
  vacationTermNote,
  type ImpactCell,
  type ImpactScheduleData,
} from "@/lib/services/vacation-impact";
import { expectDeterministic, seededShuffle } from "@/lib/testing/determinism";
import { localDateMethodsCalledBy } from "@/lib/testing/local-time";
import type { AbsenceStatus, ApprovalSnapshotShift, VacationImpact } from "@/types";

// A Monday.
const START = "2026-11-30";
const SEEDS = [1, 2, 3, 4, 5, 6];

const ANNA = "anna";
const PIOTR = "piotr";
const OLA = "ola";
const JAN = "jan";
const EWA = "ewa";

type ShiftId = "morning" | "short" | "evening" | "night";

const DICTIONARY: Record<ShiftId, ImpactCell["shift"]> = {
  morning: { name: "Ranna", startMinute: 360, endMinute: 840 },
  // Starts when the morning one does.
  short: { name: "Krótka", startMinute: 360, endMinute: 600 },
  // Ends at midnight exactly.
  evening: { name: "Popołudniowa", startMinute: 960, endMinute: 0 },
  night: { name: "Nocna", startMinute: 1320, endMinute: 360 },
};

// The day `offset` days after the start of the week.
const day = (offset: number): string => addDays(START, offset);

function cell(shiftId: ShiftId, dayOffset: number, employeeIds: string[] = [ANNA], requiredCount = 1): ImpactCell {
  return { shiftId, dayOffset, requiredCount, employeeIds, shift: DICTIONARY[shiftId] };
}

function schedule(id: string, cells: ImpactCell[], changes: Partial<ImpactScheduleData> = {}): ImpactScheduleData {
  return {
    id,
    startDate: START,
    label: null,
    status: "draft",
    version: 1,
    superseded: false,
    cells,
    approvedShifts: [],
    ...changes,
  };
}

const copyOf = (shiftId: ShiftId, changes: Partial<ApprovalSnapshotShift> = {}): ApprovalSnapshotShift => ({
  shiftId,
  ...DICTIONARY[shiftId],
  ...changes,
});

const request = (startDate: string, endDate: string = startDate) => ({ employeeId: ANNA, startDate, endDate });

const away = (employeeId: string, startDate: string, status: AbsenceStatus = "approved") => ({
  employeeId,
  status,
  startDate,
  endDate: startDate,
});

// The colliding shifts as "schedule date shift", in the order given.
const shiftsOf = (impact: VacationImpact): string[] =>
  impact.schedules.flatMap(({ id, shifts }) => shifts.map(({ date, shiftId }) => `${id} ${date} ${shiftId}`));

describe("findVacationImpact", () => {
  it("names the colliding shift with its schedule, day, hours and the people left on it", () => {
    const week = schedule("s1", [cell("morning", 2, [ANNA, PIOTR], 2)], { label: "Sklep", version: 3 });

    expect(findVacationImpact(request(day(2)), [week], [])).toStrictEqual({
      schedules: [
        {
          id: "s1",
          startDate: START,
          label: "Sklep",
          status: "draft",
          version: 3,
          shifts: [
            {
              shiftId: "morning",
              dayOffset: 2,
              date: "2026-12-02",
              dayLabel: "śr. 02.12",
              name: "Ranna",
              times: "06:00–14:00",
              endsNextDay: false,
              requiredCount: 2,
              remainingCount: 1,
              absentOthersCount: 0,
            },
          ],
        },
      ],
      collisionCount: 1,
    });
  });

  it("counts a shift that shares a moment with the days, on both edges of a night", () => {
    const week = schedule("s1", [
      cell("night", 1),
      cell("night", 2),
      cell("night", 3),
      // Ends at midnight as the first day of the request starts.
      cell("evening", 1),
      cell("evening", 2),
      cell("morning", 1),
      cell("morning", 3),
    ]);

    const impact = findVacationImpact(request(day(2)), [week], []);

    expect(shiftsOf(impact)).toStrictEqual(["s1 2026-12-01 night", "s1 2026-12-02 evening", "s1 2026-12-02 night"]);
    expect(impact.collisionCount).toBe(3);
  });

  it("counts a night shift of the last day of the week that started seven days before the request", () => {
    const week = schedule("s1", [cell("night", 6), cell("morning", 6)]);

    expect(shiftsOf(findVacationImpact(request(day(7), day(9)), [week], []))).toStrictEqual(["s1 2026-12-06 night"]);
    expect(findVacationImpact(request(day(8), day(9)), [week], [])).toStrictEqual({
      schedules: [],
      collisionCount: 0,
    });
  });

  it("goes by the name and hours of the approval for an approved schedule, by the dictionary for a draft", () => {
    const cells = [cell("morning", 1)];
    const approvedShifts = [copyOf("morning", { name: "Dawna ranna", startMinute: 1320, endMinute: 360 })];
    const approved = schedule("approved", cells, { status: "approved", approvedShifts });
    const draft = schedule("draft", cells, { approvedShifts });

    const impact = findVacationImpact(request(day(2)), [approved, draft], []);

    expect(shiftsOf(impact)).toStrictEqual(["approved 2026-12-01 morning"]);
    expect(impact.schedules[0].status).toBe("approved");
    expect(impact.schedules[0].shifts[0]).toMatchObject({
      name: "Dawna ranna",
      times: "22:00–06:00",
      endsNextDay: true,
    });
  });

  it("leaves out a shift of an approved schedule that the approval has no copy of", () => {
    const week = schedule("s1", [cell("morning", 2), cell("evening", 2)], {
      status: "approved",
      approvedShifts: [copyOf("evening")],
    });

    expect(shiftsOf(findVacationImpact(request(day(2)), [week], []))).toStrictEqual(["s1 2026-12-02 evening"]);
  });

  it("leaves out a superseded version", () => {
    const old = schedule("old", [cell("morning", 2)], {
      status: "approved",
      superseded: true,
      approvedShifts: [copyOf("morning")],
    });

    expect(findVacationImpact(request(day(2)), [old], [])).toStrictEqual({ schedules: [], collisionCount: 0 });
  });

  it("counts a shift once when the approved version and the draft of the next one both have it", () => {
    const current = schedule("v1", [cell("morning", 2)], { status: "approved", approvedShifts: [copyOf("morning")] });
    const next = schedule("v2", [cell("morning", 2), cell("evening", 2)], { version: 2 });

    const impact = findVacationImpact(request(day(2)), [current, next], []);

    expect(shiftsOf(impact)).toStrictEqual(["v1 2026-12-02 morning", "v2 2026-12-02 morning", "v2 2026-12-02 evening"]);
    expect(impact.collisionCount).toBe(2);
  });

  it("gives no schedule in which the person has no shift on those days", () => {
    const week = schedule("s1", [cell("morning", 2, [PIOTR]), cell("morning", 5)]);

    expect(findVacationImpact(request(day(2), day(3)), [week], [])).toStrictEqual({ schedules: [], collisionCount: 0 });
  });

  it("takes off the others whose approved absence meets the shift, and nobody for a request or a rejected one", () => {
    const week = schedule("s1", [cell("morning", 2, [ANNA, PIOTR, OLA, JAN, EWA], 3)]);
    const absences = [
      away(ANNA, day(2)),
      away(PIOTR, day(2)),
      away(OLA, day(2), "requested"),
      away(JAN, day(2), "rejected"),
      away(EWA, day(4)),
    ];

    const [{ shifts }] = findVacationImpact(request(day(2)), [week], absences).schedules;

    expect(shifts[0]).toMatchObject({ requiredCount: 3, remainingCount: 3, absentOthersCount: 1 });
  });

  it("judges the absences of the others against the time of the shift, past midnight too", () => {
    const week = schedule("s1", [cell("night", 2, [ANNA, PIOTR, OLA], 2)]);
    // The night runs from 02.12 into 03.12: the absence of the 3rd meets it, that of the 1st does not.
    const absences = [away(PIOTR, day(3)), away(OLA, day(1))];

    const [{ shifts }] = findVacationImpact(request(day(2)), [week], absences).schedules;

    expect(shifts[0]).toMatchObject({ remainingCount: 1, absentOthersCount: 1 });
  });

  it("judges the absences of the others by the dates, also in a week that starts before or after the request", () => {
    // The request is for 07.12 and 08.12. The night of 06.12 belongs to the week before and runs into the first day, and
    // the week of 08.12 starts after the request does.
    const earlier = schedule("earlier", [cell("night", 6, [ANNA, PIOTR, OLA, JAN], 3)]);
    const later = schedule("later", [cell("morning", 0, [ANNA, PIOTR, OLA, JAN], 3)], { startDate: day(8) });
    const absences = [away(PIOTR, day(7)), away(OLA, day(8)), away(JAN, day(5))];

    const impact = findVacationImpact(request(day(7), day(8)), [earlier, later], absences);

    expect(impact.schedules.map(({ id, shifts }) => [id, shifts[0].remainingCount])).toStrictEqual([
      ["earlier", 2],
      ["later", 2],
    ]);
  });

  it("works at the first and the last day a date can have", () => {
    const first = schedule("first", [cell("morning", 0)], { startDate: "2020-01-01" });
    const last = schedule("last", [cell("night", 0, [ANNA, PIOTR]), cell("morning", 6)], { startDate: "2099-12-31" });

    expect(shiftsOf(findVacationImpact(request("2020-01-01"), [first], []))).toStrictEqual([
      "first 2020-01-01 morning",
    ]);

    const impact = findVacationImpact(request("2099-12-31"), [last], [away(PIOTR, "2099-12-31")]);
    expect(shiftsOf(impact)).toStrictEqual(["last 2099-12-31 night"]);
    expect(impact.schedules[0].shifts[0]).toMatchObject({ remainingCount: 0, absentOthersCount: 1 });
  });

  it("orders by start date and id, then by day, start and shift, whatever the order of the input", () => {
    const schedules = [
      schedule("s3", [cell("morning", 0)], { startDate: day(7) }),
      schedule("s2", [cell("morning", 1)]),
      schedule("s1", [cell("evening", 1), cell("short", 1, [PIOTR, ANNA, OLA]), cell("morning", 1), cell("night", 0)]),
    ];
    const absences = [away(PIOTR, day(1)), away(OLA, day(5))];
    const input = { schedules, absences };
    const copy = structuredClone(input);

    const result = expectDeterministic(
      (value) => findVacationImpact(request(day(0), day(9)), value.schedules, value.absences),
      input,
      {
        variants: SEEDS.map((seed) => ({
          schedules: seededShuffle(
            schedules.map((week) => ({
              ...week,
              cells: seededShuffle(
                week.cells.map((entry) => ({ ...entry, employeeIds: seededShuffle(entry.employeeIds, seed) })),
                seed,
              ),
            })),
            seed,
          ),
          absences: seededShuffle(absences, seed),
        })),
      },
    );

    expect(shiftsOf(result)).toStrictEqual([
      "s1 2026-11-30 night",
      "s1 2026-12-01 morning",
      "s1 2026-12-01 short",
      "s1 2026-12-01 evening",
      "s2 2026-12-01 morning",
      "s3 2026-12-07 morning",
    ]);
    expect(result.collisionCount).toBe(5);
    expect(input).toStrictEqual(copy);
  });

  it("reads no local time", () => {
    const week = schedule("s1", [cell("night", 6, [ANNA, PIOTR])]);

    expect(
      localDateMethodsCalledBy(() => findVacationImpact(request(day(7)), [week], [away(PIOTR, day(7))])),
    ).toStrictEqual([]);
  });
});

describe("the windows of the reads", () => {
  it("reads schedules from seven days before the first day to the last day", () => {
    expect(IMPACT_SCHEDULES_LIMIT).toBe(30);
    expect(impactScheduleWindow(request("2026-12-02", "2026-12-05"))).toStrictEqual({
      from: "2026-11-25",
      to: "2026-12-05",
    });
    expect(impactScheduleWindow(request("2020-01-01", "2099-12-31"))).toStrictEqual({
      from: "2019-12-25",
      to: "2099-12-31",
    });
  });

  it("reads absences from the day before the first day to the day after the last", () => {
    expect(impactAbsenceWindow(request("2026-12-02", "2026-12-05"))).toStrictEqual({
      from: "2026-12-01",
      to: "2026-12-06",
    });
    expect(impactAbsenceWindow(request("2020-01-01", "2099-12-31"))).toStrictEqual({
      from: "2019-12-31",
      to: "2100-01-01",
    });
  });
});

describe("formatImpactStaffing", () => {
  it.each([
    { requiredCount: 2, remainingCount: 1, absentOthersCount: 0, text: "1 z 2, brakuje 1" },
    { requiredCount: 2, remainingCount: 2, absentOthersCount: 0, text: "2 z 2, komplet" },
    { requiredCount: 2, remainingCount: 3, absentOthersCount: 0, text: "3 z 2, nadmiar 1" },
    { requiredCount: 2, remainingCount: 0, absentOthersCount: 2, text: "0 z 2, brakuje 2 (nieobecne także: 2)" },
  ])("writes $text", ({ text, ...counts }) => {
    expect(formatImpactStaffing(counts)).toBe(`po zdjęciu tej osoby: ${text}`);
  });
});

describe("vacationTermNote", () => {
  const today = "2026-12-02";

  it.each<{ startDate: string; endDate: string; note: string | null }>([
    { startDate: "2026-11-30", endDate: "2026-12-01", note: "Dni tego wniosku już minęły." },
    { startDate: "2026-12-01", endDate: "2026-12-02", note: "Część dni tego wniosku już minęła." },
    { startDate: "2026-12-02", endDate: "2026-12-05", note: null },
    { startDate: "2026-12-03", endDate: "2026-12-05", note: null },
  ])("says $note for $startDate to $endDate", ({ startDate, endDate, note }) => {
    expect(vacationTermNote({ startDate, endDate }, today)).toBe(note);
  });
});

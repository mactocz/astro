import { describe, expect, it } from "vitest";
import {
  buildMyWeeks,
  formatApprovedAt,
  formatShiftAbsence,
  myScheduleSince,
  selectWeeks,
  warsawDate,
  type MyScheduleView,
  type OwnScheduleAbsence,
} from "@/lib/services/my-schedule";
import { expectDeterministic, seededShuffle } from "@/lib/testing/determinism";
import { localDateMethodsCalledBy } from "@/lib/testing/local-time";
import type { AbsenceStatus, AbsenceType, MyScheduleRow, MyScheduleWeek } from "@/types";

// A Sunday.
const TODAY = "2026-11-29";
const APPROVED = "2026-11-01T10:00:00+00:00";
const SEEDS = [1, 2, 3, 4, 5, 6];

interface Hours {
  name: string;
  startMinute: number;
  endMinute: number;
}

const MORNING: Hours = { name: "Rano", startMinute: 360, endMinute: 840 };
const EVENING: Hours = { name: "Wieczór", startMinute: 840, endMinute: 1320 };
const NIGHT: Hours = { name: "Noc", startMinute: 1320, endMinute: 420 };

// A row with one shift of the employee; `null` hours stand for a shift the approval has no copy of.
function shiftRow(
  scheduleId: string,
  startDate: string,
  dayOffset: number,
  hours: Hours | null = MORNING,
  approvedAt: string = APPROVED,
): MyScheduleRow {
  return {
    scheduleId,
    startDate,
    approvedAt,
    dayOffset,
    shiftName: hours?.name ?? null,
    startMinute: hours?.startMinute ?? null,
    endMinute: hours?.endMinute ?? null,
    changed: false,
    onRoster: true,
  };
}

// The one row of a schedule in which the employee has no shift.
function emptyRow(scheduleId: string, startDate: string, approvedAt: string = APPROVED): MyScheduleRow {
  return { ...shiftRow(scheduleId, startDate, 0, null, approvedAt), dayOffset: null };
}

// The one row of a new version that no longer has the employee on its roster.
function removedRow(scheduleId: string, startDate: string, approvedAt: string = APPROVED): MyScheduleRow {
  return { ...emptyRow(scheduleId, startDate, approvedAt), changed: true, onRoster: false };
}

function onlyWeek(rows: readonly MyScheduleRow[]): MyScheduleWeek {
  const weeks = buildMyWeeks(rows);
  expect(weeks).toHaveLength(1);
  return weeks[0];
}

const ids = (weeks: readonly MyScheduleWeek[]): string[] => weeks.map(({ scheduleId }) => scheduleId);

const listed = (rows: readonly MyScheduleRow[], view: MyScheduleView): string[] =>
  ids(selectWeeks(buildMyWeeks(rows), TODAY, view));

const overlapping = (rows: readonly MyScheduleRow[]): Record<string, boolean> =>
  Object.fromEntries(buildMyWeeks(rows).map(({ scheduleId, overlaps }) => [scheduleId, overlaps]));

describe("warsawDate", () => {
  it.each<{ label: string; instant: string; date: string }>([
    { label: "just before midnight in winter (UTC+1)", instant: "2026-01-14T22:59:59Z", date: "2026-01-14" },
    { label: "midnight in winter", instant: "2026-01-14T23:00:00Z", date: "2026-01-15" },
    { label: "just before midnight in summer (UTC+2)", instant: "2026-07-14T21:59:59Z", date: "2026-07-14" },
    { label: "midnight in summer", instant: "2026-07-14T22:00:00Z", date: "2026-07-15" },
    { label: "the new year, still the old one in UTC", instant: "2026-12-31T23:30:00Z", date: "2027-01-01" },
  ])("gives the day in Poland: $label", ({ instant, date }) => {
    expect(warsawDate(new Date(instant))).toBe(date);
  });
});

describe("formatApprovedAt", () => {
  it.each<{ label: string; approvedAt: string; text: string }>([
    { label: "midnight in winter", approvedAt: "2026-01-14T23:00:00+00:00", text: "15.01.2026, 00:00" },
    { label: "just after midnight in winter", approvedAt: "2026-01-14T23:05:00+00:00", text: "15.01.2026, 00:05" },
    { label: "just after midnight in summer", approvedAt: "2026-07-14T22:05:00+00:00", text: "15.07.2026, 00:05" },
    {
      label: "a time with microseconds, as the database writes it",
      approvedAt: "2026-11-28T20:11:52.504729+00:00",
      text: "28.11.2026, 21:11",
    },
  ])("writes the day and time in Poland: $label", ({ approvedAt, text }) => {
    expect(formatApprovedAt(approvedAt)).toBe(text);
  });
});

describe("myScheduleSince", () => {
  it("reads 14 days back for the current view and 372 for the past one", () => {
    expect(myScheduleSince(TODAY, "current")).toBe("2026-11-15");
    expect(myScheduleSince(TODAY, "past")).toBe("2025-11-22");
  });

  it("counts calendar days across a new year and a change of the clocks", () => {
    expect(myScheduleSince("2027-01-05", "current")).toBe("2026-12-22");
    expect(myScheduleSince("2026-04-05", "current")).toBe("2026-03-22");
  });
});

describe("buildMyWeeks", () => {
  it("gives no week for no rows", () => {
    expect(buildMyWeeks([])).toStrictEqual([]);
  });

  it("gives the seven days from the start date, whatever day of the week that is", () => {
    const week = onlyWeek([shiftRow("a", "2026-11-11", 1)]);

    expect(week.days.map(({ date, label }) => `${date} ${label}`)).toStrictEqual([
      "2026-11-11 śr. 11.11",
      "2026-11-12 czw. 12.11",
      "2026-11-13 pt. 13.11",
      "2026-11-14 sob. 14.11",
      "2026-11-15 niedz. 15.11",
      "2026-11-16 pon. 16.11",
      "2026-11-17 wt. 17.11",
    ]);
    expect(week.days.map(({ shifts }) => shifts.length)).toStrictEqual([0, 1, 0, 0, 0, 0, 0]);
  });

  it("keeps a schedule without any shift of the employee as an empty week", () => {
    const week = onlyWeek([emptyRow("a", "2026-11-23")]);

    expect(week).toStrictEqual({
      scheduleId: "a",
      startDate: "2026-11-23",
      approvedAt: APPROVED,
      lastDate: "2026-11-29",
      changed: false,
      removed: false,
      overlaps: false,
      totalMinutes: 0,
      days: week.days,
    });
    expect(week.days).toHaveLength(7);
    expect(week.days.flatMap(({ shifts }) => shifts)).toStrictEqual([]);
  });

  it("marks the week of a new version as changed, with the shifts of that version", () => {
    const week = onlyWeek([{ ...shiftRow("a", "2026-11-23", 0), changed: true }]);

    expect([week.changed, week.removed]).toStrictEqual([true, false]);
    expect(week.totalMinutes).toBe(480);
    expect(week.days[0].shifts).toHaveLength(1);
  });

  it("gives a week whose new version leaves the employee out as removed, with nothing of theirs in it", () => {
    const week = onlyWeek([removedRow("a", "2026-11-23")]);

    expect([week.changed, week.removed, week.overlaps]).toStrictEqual([true, true, false]);
    expect([week.startDate, week.approvedAt, week.lastDate]).toStrictEqual(["2026-11-23", APPROVED, "2026-11-29"]);
    expect(week.totalMinutes).toBe(0);
    expect(week.days.flatMap(({ shifts }) => shifts)).toStrictEqual([]);
  });

  it("lists the shifts of one day by start, then end, then name, and adds them all up", () => {
    const week = onlyWeek([
      shiftRow("a", "2026-11-23", 0, EVENING),
      shiftRow("a", "2026-11-23", 0, { name: "B", startMinute: 360, endMinute: 840 }),
      shiftRow("a", "2026-11-23", 0, { name: "A", startMinute: 360, endMinute: 840 }),
      shiftRow("a", "2026-11-23", 0, { name: "Z", startMinute: 360, endMinute: 600 }),
    ]);

    expect(week.days[0].shifts).toStrictEqual([
      { name: "Z", times: "06:00–10:00", endsNextDay: false, absence: null },
      { name: "A", times: "06:00–14:00", endsNextDay: false, absence: null },
      { name: "B", times: "06:00–14:00", endsNextDay: false, absence: null },
      { name: "Wieczór", times: "14:00–22:00", endsNextDay: false, absence: null },
    ]);
    expect(week.totalMinutes).toBe(240 + 480 + 480 + 480);
  });

  it("moves the last day by one for a night shift on the last day, and counts that shift in full", () => {
    const week = onlyWeek([shiftRow("a", "2026-11-23", 0, MORNING), shiftRow("a", "2026-11-23", 6, NIGHT)]);

    expect(week.lastDate).toBe("2026-11-30");
    expect(week.totalMinutes).toBe(480 + 540);
    expect(week.days[6].shifts).toStrictEqual([
      { name: "Noc", times: "22:00–07:00", endsNextDay: true, absence: null },
    ]);
  });

  it.each<{ label: string; rows: MyScheduleRow[] }>([
    { label: "a night shift on an earlier day", rows: [shiftRow("a", "2026-11-23", 5, NIGHT)] },
    { label: "a day shift on the last day", rows: [shiftRow("a", "2026-11-23", 6, EVENING)] },
  ])("ends the week on its seventh day with $label", ({ rows }) => {
    expect(onlyWeek(rows).lastDate).toBe("2026-11-29");
  });

  it("takes the latest start date the database accepts, with a night shift on its last day", () => {
    const week = onlyWeek([shiftRow("a", "2099-12-31", 6, NIGHT)]);

    expect(week.days[6].date).toBe("2100-01-06");
    expect(week.lastDate).toBe("2100-01-07");
  });

  it("shows a shift the approval has no copy of as unavailable, after the others, outside the sum and the last day", () => {
    const week = onlyWeek([shiftRow("a", "2026-11-23", 6, null), shiftRow("a", "2026-11-23", 6, EVENING)]);

    expect(week.days[6].shifts).toStrictEqual([
      { name: "Wieczór", times: "14:00–22:00", endsNextDay: false, absence: null },
      { name: "(niedostępne)", times: "", endsNextDay: false, absence: null },
    ]);
    expect(week.totalMinutes).toBe(480);
    expect(week.lastDate).toBe("2026-11-29");
  });

  it("keeps the schedules apart, each with its own days, sum and approval", () => {
    const weeks = buildMyWeeks([
      shiftRow("b", "2026-11-30", 1, NIGHT, "2026-11-02T10:00:00+00:00"),
      shiftRow("a", "2026-11-23", 0, MORNING),
    ]);

    expect(
      weeks.map(({ scheduleId, startDate, approvedAt, totalMinutes }) => [
        scheduleId,
        startDate,
        approvedAt,
        totalMinutes,
      ]),
    ).toStrictEqual([
      ["a", "2026-11-23", APPROVED, 480],
      ["b", "2026-11-30", "2026-11-02T10:00:00+00:00", 540],
    ]);
  });

  describe("overlaps", () => {
    it("marks both schedules of the same seven days", () => {
      expect(overlapping([emptyRow("a", "2026-11-23"), emptyRow("b", "2026-11-23")])).toStrictEqual({
        a: true,
        b: true,
      });
    });

    it("marks both schedules that share one day", () => {
      expect(overlapping([emptyRow("a", "2026-11-23"), emptyRow("b", "2026-11-29")])).toStrictEqual({
        a: true,
        b: true,
      });
    });

    // a and c share no day, yet each shares some with b; d starts the day after c ends.
    it("marks every schedule of a chain, also those that share no day with each other, and not the one after it", () => {
      const rows = [
        emptyRow("c", "2026-11-10"),
        emptyRow("a", "2026-11-02"),
        emptyRow("d", "2026-11-17"),
        emptyRow("b", "2026-11-06"),
      ];

      expect(overlapping(rows)).toStrictEqual({ a: true, b: true, c: true, d: false });
    });

    it("does not mark neighbouring weeks, also when a night shift runs from one into the other", () => {
      expect(overlapping([shiftRow("a", "2026-11-23", 6, NIGHT), emptyRow("b", "2026-11-30")])).toStrictEqual({
        a: false,
        b: false,
      });
    });

    it("does not mark a schedule for its own several shifts", () => {
      expect(overlapping([shiftRow("a", "2026-11-23", 0), shiftRow("a", "2026-11-23", 1)])).toStrictEqual({
        a: false,
      });
    });

    it("neither marks a removed week nor another week of the same days because of it", () => {
      expect(overlapping([removedRow("a", "2026-11-23"), emptyRow("b", "2026-11-23")])).toStrictEqual({
        a: false,
        b: false,
      });
    });

    it("still marks the other weeks of the same days, a removed week among them or not", () => {
      const rows = [removedRow("a", "2026-11-23"), emptyRow("b", "2026-11-23"), emptyRow("c", "2026-11-23")];

      expect(overlapping(rows)).toStrictEqual({ a: false, b: true, c: true });
    });

    // a and c share the 8th; the removed b starts between them and is left out of the comparison of neighbours.
    it("compares the weeks on both sides of a removed one with each other", () => {
      const rows = [emptyRow("a", "2026-11-02"), removedRow("b", "2026-11-06"), emptyRow("c", "2026-11-08")];

      expect(overlapping(rows)).toStrictEqual({ a: true, b: false, c: true });
    });

    it("counts a schedule that the view does not list", () => {
      // "old" ended two days before today, so only "now" is current; they share the 27th.
      const rows = [emptyRow("old", "2026-11-21"), emptyRow("now", "2026-11-27")];

      const shown = selectWeeks(buildMyWeeks(rows), TODAY, "current");

      expect(shown.map(({ scheduleId, overlaps }) => [scheduleId, overlaps])).toStrictEqual([["now", true]]);
    });
  });

  it("does not depend on the order of the rows and leaves them as they were", () => {
    const rows = [
      shiftRow("a", "2026-11-23", 0, MORNING),
      shiftRow("a", "2026-11-23", 0, EVENING),
      shiftRow("a", "2026-11-23", 0, null),
      shiftRow("a", "2026-11-23", 6, NIGHT),
      shiftRow("b", "2026-11-23", 2, NIGHT),
      { ...shiftRow("c", "2026-11-30", 3, MORNING), changed: true },
      emptyRow("d", "2026-12-14"),
      removedRow("e", "2026-11-30"),
    ];
    const before = structuredClone(rows);

    const weeks = expectDeterministic(buildMyWeeks, rows, {
      variants: SEEDS.map((seed) => seededShuffle(rows, seed)),
    });

    expect(ids(weeks)).toStrictEqual(["a", "b", "c", "e", "d"]);
    expect(weeks.map(({ changed, removed, overlaps }) => [changed, removed, overlaps])).toStrictEqual([
      [false, false, true],
      [false, false, true],
      [true, false, false],
      [true, true, false],
      [false, false, false],
    ]);
    expect(rows).toStrictEqual(before);
  });
});

// An absence of the employee; approved and a leave unless said otherwise.
function absence(
  startDate: string,
  endDate: string = startDate,
  type: AbsenceType = "vacation",
  status: AbsenceStatus = "approved",
): OwnScheduleAbsence {
  return { type, status, startDate, endDate };
}

// The kind each shift of the week carries, day by day.
const absencesOnDays = (week: MyScheduleWeek): (AbsenceType | null)[][] =>
  week.days.map(({ shifts }) => shifts.map((shift) => shift.absence));

// The week that starts on Monday the 23rd, with one shift on the given day.
const weekWith = (dayOffset: number, hours: Hours | null, absences: OwnScheduleAbsence[]): MyScheduleWeek => {
  const weeks = buildMyWeeks([shiftRow("a", "2026-11-23", dayOffset, hours)], absences);
  expect(weeks).toHaveLength(1);
  return weeks[0];
};

describe("buildMyWeeks with absences", () => {
  it.each<AbsenceType>(["vacation", "sick_leave", "other"])(
    "marks a shift on a day of an approved absence of the kind %s",
    (type) => {
      const week = weekWith(2, MORNING, [absence("2026-11-25", "2026-11-25", type)]);

      expect(absencesOnDays(week)).toStrictEqual([[], [], [type], [], [], [], []]);
    },
  );

  it.each<AbsenceStatus>(["requested", "rejected"])("marks nothing for a %s absence", (status) => {
    const week = weekWith(2, MORNING, [absence("2026-11-25", "2026-11-25", "vacation", status)]);

    expect(absencesOnDays(week).flat()).toStrictEqual([null]);
  });

  it.each<{ label: string; startDate: string; endDate: string; marked: boolean }>([
    { label: "ends the day before the shift", startDate: "2026-11-20", endDate: "2026-11-24", marked: false },
    { label: "ends on the day of the shift", startDate: "2026-11-20", endDate: "2026-11-25", marked: true },
    { label: "starts on the day of the shift", startDate: "2026-11-25", endDate: "2026-12-02", marked: true },
    { label: "starts the day after the shift", startDate: "2026-11-26", endDate: "2026-12-02", marked: false },
  ])("marks a day shift for an absence that $label: $marked", ({ startDate, endDate, marked }) => {
    const week = weekWith(2, MORNING, [absence(startDate, endDate)]);

    expect(week.days[2].shifts[0].absence).toBe(marked ? "vacation" : null);
  });

  it("marks a night shift that runs into the first day of an absence", () => {
    const week = weekWith(1, NIGHT, [absence("2026-11-25")]);

    expect(week.days[1].shifts[0].absence).toBe("vacation");
  });

  it("marks a night shift of the last day for an absence that starts the day after the week", () => {
    const week = weekWith(6, NIGHT, [absence("2026-11-30")]);

    expect(week.days[6].shifts[0].absence).toBe("vacation");
  });

  it("marks a night shift that starts on the last day of an absence, and not one that starts the day after", () => {
    expect(weekWith(2, NIGHT, [absence("2026-11-25")]).days[2].shifts[0].absence).toBe("vacation");
    expect(weekWith(3, NIGHT, [absence("2026-11-25")]).days[3].shifts[0].absence).toBeNull();
  });

  it("does not mark a shift that ends at midnight as the absence starts", () => {
    const untilMidnight: Hours = { name: "Do północy", startMinute: 960, endMinute: 0 };

    expect(weekWith(1, untilMidnight, [absence("2026-11-25")]).days[1].shifts[0].absence).toBeNull();
    expect(weekWith(2, untilMidnight, [absence("2026-11-25")]).days[2].shifts[0].absence).toBe("vacation");
  });

  it("marks no shift whose hours are not known", () => {
    const week = weekWith(2, null, [absence("2026-11-23", "2026-11-29")]);

    expect(week.days[2].shifts).toStrictEqual([
      { name: "(niedostępne)", times: "", endsNextDay: false, absence: null },
    ]);
  });

  it.each<{ label: string; absences: OwnScheduleAbsence[]; named: AbsenceType }>([
    {
      label: "the one that starts earlier",
      absences: [absence("2026-11-25", "2026-11-28", "vacation"), absence("2026-11-24", "2026-11-25", "sick_leave")],
      named: "sick_leave",
    },
    {
      label: "of two with one start the one that lasts longer",
      absences: [absence("2026-11-25", "2026-11-25", "other"), absence("2026-11-25", "2026-11-27", "vacation")],
      named: "vacation",
    },
    {
      label: "of two with the same days the first by kind",
      absences: [absence("2026-11-25", "2026-11-25", "vacation"), absence("2026-11-25", "2026-11-25", "other")],
      named: "other",
    },
    {
      label: "an approved one, whatever a requested one that starts earlier says",
      absences: [
        absence("2026-11-23", "2026-11-29", "vacation", "requested"),
        absence("2026-11-25", "2026-11-25", "sick_leave"),
      ],
      named: "sick_leave",
    },
  ])("names $label of several absences", ({ absences, named }) => {
    expect(weekWith(2, MORNING, absences).days[2].shifts[0].absence).toBe(named);
    expect(weekWith(2, MORNING, [...absences].reverse()).days[2].shifts[0].absence).toBe(named);
  });

  // On the 25th the morning shift meets no absence, while the night shift runs into the one that starts on the 26th.
  it("gives each shift the absence that the shift itself meets, not one of its day", () => {
    const rows = [
      shiftRow("a", "2026-11-23", 0, MORNING),
      shiftRow("a", "2026-11-23", 2, MORNING),
      shiftRow("a", "2026-11-23", 2, NIGHT),
    ];

    const [week] = buildMyWeeks(rows, [
      absence("2026-11-26", "2026-11-27"),
      absence("2026-11-23", "2026-11-23", "other"),
    ]);

    expect(absencesOnDays(week)).toStrictEqual([["other"], [], [null, "vacation"], [], [], [], []]);
  });

  it("changes neither the days, the sum, the last day nor the overlap", () => {
    const rows = [shiftRow("a", "2026-11-23", 0, MORNING), shiftRow("a", "2026-11-23", 6, NIGHT)];
    const [plain] = buildMyWeeks(rows);
    const [marked] = buildMyWeeks(rows, [absence("2026-11-01", "2026-12-31")]);

    expect(absencesOnDays(marked).flat()).toStrictEqual(["vacation", "vacation"]);
    expect({
      ...marked,
      days: marked.days.map((day) => ({ ...day, shifts: day.shifts.map((shift) => ({ ...shift, absence: null })) })),
    }).toStrictEqual(plain);
  });

  it("does not depend on the order of the rows and the absences, which it leaves as they were", () => {
    const rows = [
      shiftRow("a", "2026-11-23", 0, MORNING),
      shiftRow("a", "2026-11-23", 2, NIGHT),
      shiftRow("a", "2026-11-23", 4, EVENING),
      shiftRow("b", "2026-11-30", 1, MORNING),
    ];
    const absences = [
      absence("2026-11-23", "2026-11-23", "vacation"),
      absence("2026-11-23", "2026-11-23", "sick_leave"),
      absence("2026-11-26", "2026-11-26", "other"),
      absence("2026-11-27", "2026-12-01", "vacation", "requested"),
      absence("2026-12-01", "2026-12-04", "sick_leave"),
    ];
    const input = { rows, absences };
    const before = structuredClone(input);

    const weeks = expectDeterministic((value) => buildMyWeeks(value.rows, value.absences), input, {
      variants: SEEDS.map((seed) => ({ rows: seededShuffle(rows, seed), absences: seededShuffle(absences, seed) })),
    });

    expect(weeks.map(absencesOnDays)).toStrictEqual([
      [["sick_leave"], [], ["other"], [], [null], [], []],
      [[], ["sick_leave"], [], [], [], [], []],
    ]);
    expect(input).toStrictEqual(before);
  });
});

describe("formatShiftAbsence", () => {
  it.each<{ type: AbsenceType; text: string }>([
    { type: "vacation", text: "W tym czasie masz zatwierdzoną nieobecność: urlop." },
    { type: "sick_leave", text: "W tym czasie masz zatwierdzoną nieobecność: zwolnienie lekarskie (L4)." },
    { type: "other", text: "W tym czasie masz zatwierdzoną nieobecność: inna nieobecność." },
  ])("says in words that the shift falls on an absence of the kind $type", ({ type, text }) => {
    expect(formatShiftAbsence(type)).toBe(text);
  });
});

describe("selectWeeks", () => {
  it("keeps a week current on its last day and past from the day after", () => {
    const rows = [emptyRow("ends-today", "2026-11-23"), emptyRow("ended-yesterday", "2026-11-22")];

    expect(listed(rows, "current")).toStrictEqual(["ends-today"]);
    expect(listed(rows, "past")).toStrictEqual(["ended-yesterday"]);
  });

  it("keeps a week current on the day its last night shift ends", () => {
    const rows = [shiftRow("a", "2026-11-22", 6, NIGHT)];

    expect(listed(rows, "current")).toStrictEqual(["a"]);
    expect(listed(rows, "past")).toStrictEqual([]);
  });

  it("lists a past week that starts 365 days before today, and not one that starts a day earlier", () => {
    const rows = [emptyRow("at-limit", "2025-11-29"), emptyRow("too-old", "2025-11-28")];

    expect(listed(rows, "past")).toStrictEqual(["at-limit"]);
    expect(listed(rows, "current")).toStrictEqual([]);
  });

  it("lists the current weeks from the earliest start and the past weeks from the latest", () => {
    const rows = [
      emptyRow("later", "2026-12-14"),
      emptyRow("now", "2026-11-23"),
      emptyRow("next", "2026-11-30"),
      emptyRow("long-ago", "2026-10-05"),
      emptyRow("last", "2026-11-16"),
    ];

    expect(listed(rows, "current")).toStrictEqual(["now", "next", "later"]);
    expect(listed(rows, "past")).toStrictEqual(["last", "long-ago"]);
  });

  it.each<{ view: MyScheduleView; startDate: string }>([
    { view: "current", startDate: "2026-11-30" },
    { view: "past", startDate: "2026-11-16" },
  ])("puts the later approval of the same period first in the $view view, then goes by id", ({ view, startDate }) => {
    const rows = [
      emptyRow("a-earlier", startDate, "2026-11-01T10:00:00+00:00"),
      // Later than the next one by half a second, which the database writes with a fraction.
      emptyRow("z-latest", startDate, "2026-11-02T10:00:00.5+00:00"),
      emptyRow("c-tie", startDate, "2026-11-02T10:00:00+00:00"),
      emptyRow("b-tie", startDate, "2026-11-02T10:00:00+00:00"),
    ];

    expect(listed(rows, view)).toStrictEqual(["z-latest", "b-tie", "c-tie", "a-earlier"]);
  });

  it.each<MyScheduleView>(["current", "past"])(
    "does not depend on the order of the weeks and leaves them as they were (%s)",
    (view) => {
      const weeks = buildMyWeeks([
        emptyRow("a", "2026-11-16"),
        emptyRow("b", "2026-11-16"),
        emptyRow("c", "2026-11-09", "2026-11-02T10:00:00+00:00"),
        emptyRow("d", "2026-11-30"),
        emptyRow("e", "2026-11-30"),
        emptyRow("f", "2026-12-07"),
      ]);
      const before = structuredClone(weeks);

      const selected = expectDeterministic(
        (input: readonly MyScheduleWeek[]) => selectWeeks(input, TODAY, view),
        weeks,
        { variants: SEEDS.map((seed) => seededShuffle(weeks, seed)) },
      );

      expect(ids(selected)).toStrictEqual(view === "current" ? ["d", "e", "f"] : ["a", "b", "c"]);
      expect(weeks).toStrictEqual(before);
    },
  );
});

describe("my-schedule", () => {
  it("never reads the local time zone", () => {
    const called = localDateMethodsCalledBy(() => {
      const weeks = buildMyWeeks(
        [shiftRow("a", "2026-11-23", 6, NIGHT), emptyRow("b", "2026-11-23")],
        [absence("2026-11-30")],
      );
      selectWeeks(weeks, TODAY, "current");
      selectWeeks(weeks, TODAY, "past");
      myScheduleSince(TODAY, "past");
      warsawDate(new Date(Date.UTC(2026, 10, 28, 23, 30)));
      formatApprovedAt(APPROVED);
    });

    expect(called).toStrictEqual([]);
  });
});

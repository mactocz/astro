import { describe, expect, it } from "vitest";
import {
  canRemoveOwnAbsence,
  describeOwnAbsence,
  OWN_ABSENCE_TYPES,
  overlappingOwnAbsences,
  ownAbsenceSourceLabel,
  validateOwnAbsenceInput,
} from "@/lib/services/own-absence";
import { expectDeterministic, seededShuffle } from "@/lib/testing/determinism";
import type { Absence, AbsenceStatus, OwnAbsenceFieldErrors } from "@/types";

const ANNA = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const TODAY = "2026-12-01";
const YESTERDAY = "2026-11-30";
// The dash that joins the two ends of a range; kept apart from the text so that it is never a hyphen by accident.
const DASH = String.fromCharCode(0x2013);

const validInput = { type: "sick_leave", startDate: "2026-12-07", endDate: "2026-12-11" };
const validate = (overrides: Record<string, unknown> = {}) =>
  validateOwnAbsenceInput({ ...validInput, ...overrides }, TODAY);

function errorsOf(overrides: Record<string, unknown>): OwnAbsenceFieldErrors {
  const result = validate(overrides);
  if (result.ok) {
    throw new Error(`expected invalid input, got ${JSON.stringify(result.value)}`);
  }
  return result.errors;
}

function absence(
  id: string,
  startDate: string,
  endDate: string = startDate,
  status: AbsenceStatus = "approved",
): Absence {
  return {
    id,
    employeeId: ANNA,
    type: "vacation",
    status,
    reportedBy: "planner",
    startDate,
    endDate,
    createdAt: "2026-11-01T10:00:00.000Z",
  };
}

describe("OWN_ABSENCE_TYPES", () => {
  it("offers a sick leave, another absence and, last, leave as a request", () => {
    expect(OWN_ABSENCE_TYPES).toStrictEqual([
      { value: "sick_leave", label: "Zwolnienie lekarskie (L4)" },
      { value: "other", label: "Inna nieobecność" },
      { value: "vacation", label: "Urlop (wniosek)" },
    ]);
  });
});

describe("validateOwnAbsenceInput", () => {
  it.each(["sick_leave", "other", "vacation"])("takes a %s", (type) => {
    expect(validate({ type })).toStrictEqual({ ok: true, value: { ...validInput, type } });
  });

  it("leaves every other key out of the value", () => {
    const result = validate({ employeeId: ANNA, status: "rejected", reportedBy: "planner", id: ANNA });

    expect(result).toStrictEqual({ ok: true, value: validInput });
  });

  it.each(["holiday", "", "Sick_leave", "Vacation", undefined, null, 1])("refuses the type %j", (type) => {
    expect(errorsOf({ type })).toStrictEqual({
      type: "Wybierz rodzaj: zwolnienie lekarskie (L4), inną nieobecność albo urlop (wniosek).",
    });
  });

  it("takes a first day of today and refuses one of yesterday, on the first day alone", () => {
    expect(validate({ startDate: TODAY }).ok).toBe(true);
    expect(errorsOf({ startDate: YESTERDAY })).toStrictEqual({
      startDate: "Data początku nie może być wcześniejsza niż dzisiaj. Wcześniejszą nieobecność wpisze planista.",
    });
  });

  it("takes a single day, and refuses an end before the start on the last day", () => {
    expect(validate({ startDate: TODAY, endDate: TODAY }).ok).toBe(true);
    expect(errorsOf({ endDate: "2026-12-06" })).toStrictEqual({
      endDate: "Data końca nie może być wcześniejsza niż data początku.",
    });
  });

  it("reports a first day before today and an end before it together", () => {
    expect(Object.keys(errorsOf({ startDate: YESTERDAY, endDate: "2026-11-29" }))).toStrictEqual([
      "startDate",
      "endDate",
    ]);
  });

  it.each(["", "2026-02-30", "07.12.2026", "2100-01-01", "2019-12-31", undefined, 20261207])(
    "refuses %j as a day of either field",
    (date) => {
      expect(errorsOf({ startDate: date }).startDate).toContain("Podaj poprawną datę początku nieobecności");
      expect(errorsOf({ endDate: date }).endDate).toContain("Podaj poprawną datę końca nieobecności");
    },
  );

  it.each([null, undefined, "text", 5])("treats %j as empty fields", (raw) => {
    const result = validateOwnAbsenceInput(raw, TODAY);

    expect(result.ok ? [] : Object.keys(result.errors)).toStrictEqual(["type", "startDate", "endDate"]);
  });
});

describe("canRemoveOwnAbsence", () => {
  // Every type with every status, of an own row that starts today: only a leave that was decided stays.
  it.each([
    { type: "sick_leave", status: "approved", expected: true },
    { type: "sick_leave", status: "requested", expected: true },
    { type: "sick_leave", status: "rejected", expected: true },
    { type: "other", status: "approved", expected: true },
    { type: "other", status: "requested", expected: true },
    { type: "other", status: "rejected", expected: true },
    { type: "vacation", status: "requested", expected: true },
    { type: "vacation", status: "approved", expected: false },
    { type: "vacation", status: "rejected", expected: false },
  ] as const)("is $expected for an own $type with the status $status", ({ type, status, expected }) => {
    expect(canRemoveOwnAbsence({ reportedBy: "employee", startDate: TODAY, type, status }, TODAY)).toBe(expected);
  });

  it.each([
    { type: "sick_leave", status: "approved" },
    { type: "vacation", status: "requested" },
  ] as const)("takes an own $type from today on, not from yesterday and not of the planner", ({ type, status }) => {
    const own = { reportedBy: "employee", type, status } as const;

    expect(canRemoveOwnAbsence({ ...own, startDate: TODAY }, TODAY)).toBe(true);
    expect(canRemoveOwnAbsence({ ...own, startDate: "2027-01-04" }, TODAY)).toBe(true);
    expect(canRemoveOwnAbsence({ ...own, startDate: YESTERDAY }, TODAY)).toBe(false);
    expect(canRemoveOwnAbsence({ ...own, reportedBy: "planner", startDate: TODAY }, TODAY)).toBe(false);
    expect(canRemoveOwnAbsence({ ...own, reportedBy: "planner", startDate: "2027-01-04" }, TODAY)).toBe(false);
  });
});

describe("overlappingOwnAbsences", () => {
  const range = { startDate: "2026-12-07", endDate: "2026-12-11" };

  it("counts one shared day at either end, and not the day before or after", () => {
    const absences = [
      absence("ends-before", "2026-12-04", "2026-12-06"),
      absence("shares-first", "2026-12-04", "2026-12-07"),
      absence("shares-last", "2026-12-11", "2026-12-14"),
      absence("starts-after", "2026-12-12", "2026-12-14"),
    ];

    expect(overlappingOwnAbsences(absences, range).map(({ id }) => id)).toStrictEqual(["shares-last", "shares-first"]);
  });

  it("counts an absence inside the range and one around it", () => {
    const absences = [absence("inside", "2026-12-09"), absence("around", "2026-12-01", "2026-12-31")];

    expect(overlappingOwnAbsences(absences, range).map(({ id }) => id)).toStrictEqual(["inside", "around"]);
  });

  it("leaves a rejected absence out and keeps a requested one", () => {
    const absences = [
      absence("rejected", "2026-12-08", "2026-12-08", "rejected"),
      absence("requested", "2026-12-08", "2026-12-08", "requested"),
    ];

    expect(overlappingOwnAbsences(absences, range).map(({ id }) => id)).toStrictEqual(["requested"]);
  });

  it("gives the order of sortAbsences whatever the order of the input, which it leaves alone", () => {
    const absences = [
      absence("b", "2026-12-08"),
      absence("a", "2026-12-08"),
      absence("c", "2026-12-10"),
      absence("d", "2026-12-01", "2026-12-07"),
      absence("e", "2027-01-04"),
    ];
    const before = [...absences];

    const result = expectDeterministic((input: Absence[]) => overlappingOwnAbsences(input, range), absences, {
      variants: [1, 2, 3].map((seed) => seededShuffle(absences, seed)),
    });

    expect(result.map(({ id }) => id)).toStrictEqual(["c", "a", "b", "d"]);
    expect(absences).toStrictEqual(before);
  });
});

describe("what the owner reads", () => {
  it("says who entered an absence", () => {
    expect(ownAbsenceSourceLabel("employee")).toBe("Zgłoszona przez Ciebie");
    expect(ownAbsenceSourceLabel("planner")).toBe("Wpisana przez planistę");
  });

  it("words the type, the days with their number, the status and the source", () => {
    expect(describeOwnAbsence(absence("a", "2026-12-07", "2026-12-09"))).toStrictEqual({
      type: "Urlop",
      days: `07.12${DASH}09.12.2026 (3 dni)`,
      status: "Zatwierdzona",
      source: "Wpisana przez planistę",
    });
  });
});

import { describe, expect, it } from "vitest";
import {
  VERSION_MESSAGES,
  changedShifts,
  classifyDiscardFailure,
  classifyVersionFailure,
  describeVersions,
  type VersionsOverview,
} from "@/lib/services/schedule-version";
import { expectDeterministic, seededShuffle } from "@/lib/testing/determinism";
import type { ApprovalSnapshotShift, ScheduleStatus, ScheduleVersion, Shift } from "@/types";

function version(number: number, status: ScheduleStatus): ScheduleVersion {
  return { id: `v${number}`, version: number, status };
}

const approved = (number: number) => version(number, "approved");
const draft = (number: number) => version(number, "draft");

// The overview of `versions` seen from `id`, which must be the same for every order of the list.
function overview(versions: ScheduleVersion[], id: string): VersionsOverview {
  return expectDeterministic((list: ScheduleVersion[]) => describeVersions(list, id), versions, {
    variants: [[...versions].reverse(), ...[1, 2, 3, 4].map((seed) => seededShuffle(versions, seed))],
  });
}

const NOTHING: VersionsOverview = {
  current: null,
  draft: null,
  supersededBy: null,
  previous: null,
  canCreate: false,
  canDiscard: false,
};

describe("describeVersions", () => {
  it("offers a new version of a single approved schedule", () => {
    expect(overview([approved(1)], "v1")).toStrictEqual({ ...NOTHING, current: approved(1), canCreate: true });
  });

  it("offers nothing on an original draft: it is not to be discarded", () => {
    expect(overview([draft(1)], "v1")).toStrictEqual({ ...NOTHING, draft: draft(1) });
  });

  it("names the draft on the current version and offers no second one", () => {
    expect(overview([approved(1), draft(2)], "v1")).toStrictEqual({
      ...NOTHING,
      current: approved(1),
      draft: draft(2),
    });
  });

  it("offers to discard the draft of a new version and names what the employees see", () => {
    expect(overview([approved(1), draft(2)], "v2")).toStrictEqual({
      ...NOTHING,
      current: approved(1),
      draft: draft(2),
      previous: approved(1),
      canDiscard: true,
    });
  });

  it("names the current version on a superseded one and offers nothing there", () => {
    expect(overview([approved(1), approved(2)], "v1")).toStrictEqual({
      ...NOTHING,
      current: approved(2),
      supersededBy: approved(2),
    });
  });

  it("offers a new version of the later of two approved ones and links the earlier one", () => {
    expect(overview([approved(1), approved(2)], "v2")).toStrictEqual({
      ...NOTHING,
      current: approved(2),
      previous: approved(1),
      canCreate: true,
    });
  });

  it("takes the highest number, not the next one, as what supersedes, and the nearest lower one as the previous", () => {
    const series = [approved(1), approved(2), approved(3), draft(4)];

    expect(overview(series, "v1").supersededBy).toStrictEqual(approved(3));
    expect(overview(series, "v1").previous).toBeNull();
    expect(overview(series, "v2").supersededBy).toStrictEqual(approved(3));
    expect(overview(series, "v2").previous).toStrictEqual(approved(1));
    expect(overview(series, "v3")).toStrictEqual({
      ...NOTHING,
      current: approved(3),
      draft: draft(4),
      previous: approved(2),
    });
    expect(overview(series, "v4").previous).toStrictEqual(approved(3));
    expect(overview(series, "v4").supersededBy).toBeNull();
  });

  it("compares numbers as numbers", () => {
    expect(overview([approved(9), approved(10)], "v9").supersededBy).toStrictEqual(approved(10));
  });

  it.each<[string, ScheduleVersion[]]>([
    ["an empty series", []],
    ["a series without that version", [draft(1)]],
    ["an approved series without that version", [approved(1)]],
  ])("offers nothing for an unknown id in %s", (_label, versions) => {
    const result = overview(versions, "missing");

    expect(result.supersededBy).toBeNull();
    expect(result.previous).toBeNull();
    expect(result.canCreate).toBe(false);
    expect(result.canDiscard).toBe(false);
  });

  it("leaves its input unchanged", () => {
    const input = [approved(1), approved(2), draft(3)];
    const before = structuredClone(input);

    describeVersions(input, "v2");

    expect(input).toStrictEqual(before);
  });
});

describe("changedShifts", () => {
  const MORNING: ApprovalSnapshotShift = { shiftId: "s-morning", name: "Rano", startMinute: 360, endMinute: 840 };
  const EVENING: ApprovalSnapshotShift = { shiftId: "s-evening", name: "Wieczór", startMinute: 840, endMinute: 1320 };
  const NIGHT: ApprovalSnapshotShift = { shiftId: "s-night", name: "Noc", startMinute: 1320, endMinute: 360 };

  type LiveShift = Pick<Shift, "id" | "name" | "startMinute" | "endMinute">;

  const live = (
    { shiftId, name, startMinute, endMinute }: ApprovalSnapshotShift,
    changes: Partial<LiveShift> = {},
  ): LiveShift => ({ id: shiftId, name, startMinute, endMinute, ...changes });

  const data = ({ name, startMinute, endMinute }: ApprovalSnapshotShift) => ({ name, startMinute, endMinute });

  it("finds nothing when the dictionary holds what was approved", () => {
    expect(changedShifts([MORNING, NIGHT], [live(MORNING), live(NIGHT)], ["s-morning", "s-night"])).toStrictEqual([]);
  });

  it.each<[string, Partial<LiveShift>]>([
    ["another name", { name: "Poranna" }],
    ["another start", { startMinute: 420 }],
    ["another end", { endMinute: 900 }],
    ["other hours", { startMinute: 420, endMinute: 900 }],
  ])("lists a shift with %s as what it was and what it is", (_label, changes) => {
    expect(changedShifts([MORNING], [live(MORNING, changes)], ["s-morning"])).toStrictEqual([
      { shiftId: "s-morning", before: data(MORNING), after: { ...data(MORNING), ...changes } },
    ]);
  });

  it("leaves out a changed shift that the draft no longer uses", () => {
    const current = [live(MORNING, { name: "Poranna" }), live(NIGHT)];

    expect(changedShifts([MORNING, NIGHT], current, ["s-night"])).toStrictEqual([]);
  });

  it("leaves out a shift that only the draft has", () => {
    const current = [live(MORNING), live(EVENING, { name: "Popołudnie" })];

    expect(changedShifts([MORNING], current, ["s-morning", "s-evening"])).toStrictEqual([]);
  });

  it("leaves out a shift that the dictionary does not hold", () => {
    expect(changedShifts([MORNING], [], ["s-morning"])).toStrictEqual([]);
  });

  it("lists each shift once, in the order of the approved start, however often and in whatever order it is used", () => {
    const input = {
      snapshot: [NIGHT, EVENING, MORNING],
      current: [
        live(EVENING, { endMinute: 1380 }),
        live(NIGHT, { name: "Nocna" }),
        live(MORNING, { startMinute: 420 }),
      ],
      used: ["s-night", "s-morning", "s-evening", "s-morning"],
    };

    const result = expectDeterministic(
      ({ snapshot, current, used }: typeof input) => changedShifts(snapshot, current, used),
      input,
      {
        variants: [1, 2, 3, 4, 5].map((seed) => ({
          snapshot: seededShuffle(input.snapshot, seed),
          current: seededShuffle(input.current, seed + 1),
          used: seededShuffle(input.used, seed + 2),
        })),
      },
    );

    expect(result.map((change) => change.shiftId)).toStrictEqual(["s-morning", "s-evening", "s-night"]);
  });

  it("orders shifts of the same start by name, end and id", () => {
    const same = (shiftId: string, name: string, endMinute: number): ApprovalSnapshotShift => ({
      shiftId,
      name,
      startMinute: 360,
      endMinute,
    });
    const snapshot = [same("d", "B", 840), same("c", "A", 900), same("b", "A", 840), same("a", "A", 840)];
    const current = snapshot.map((shift) => live(shift, { startMinute: 400 }));

    expect(changedShifts(snapshot, current, ["a", "b", "c", "d"]).map((change) => change.shiftId)).toStrictEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  it("copies the name and the hours only", () => {
    const current = [{ ...live(MORNING, { name: "Poranna" }), createdAt: "2026-01-01T10:00:00.000Z" }];

    const [change] = changedShifts([MORNING], current, ["s-morning"]);

    expect(Object.keys(change.before)).toStrictEqual(["name", "startMinute", "endMinute"]);
    expect(Object.keys(change.after)).toStrictEqual(["name", "startMinute", "endMinute"]);
  });
});

const DRAFT_ID = "0b5e2d6e-7c1a-4f8e-9a53-2d1f6c3b8e90";

describe("classifyVersionFailure", () => {
  it.each<[string, string | undefined, string | null | undefined, ReturnType<typeof classifyVersionFailure>]>([
    ["a schedule that is not there", "PT404", null, { kind: "not_found" }],
    ["a draft that exists", "PT409", DRAFT_ID, { kind: "version_draft_exists", id: DRAFT_ID }],
    ["a draft without its id", "PT409", null, { kind: "failed" }],
    ["a draft with no details at all", "PT409", undefined, { kind: "failed" }],
    ["a draft with empty details", "PT409", "", { kind: "failed" }],
    ["a draft whose details are not an id", "PT409", "3", { kind: "failed" }],
    ["a draft whose details hold more than the id", "PT409", `${DRAFT_ID} `, { kind: "failed" }],
    ["a schedule that is not the current version", "PT412", null, { kind: "schedule_changed" }],
    ["a refusal of the role", "42501", null, { kind: "failed" }],
    ["a unique violation", "23505", DRAFT_ID, { kind: "failed" }],
    ["no code at all", undefined, undefined, { kind: "failed" }],
  ])("reads %s (%s, %j)", (_label, code, details, expected) => {
    expect(classifyVersionFailure(code, details)).toStrictEqual(expected);
  });
});

describe("classifyDiscardFailure", () => {
  it.each<[string, string | undefined, ReturnType<typeof classifyDiscardFailure>["kind"]]>([
    ["a schedule that is not there", "PT404", "not_found"],
    ["an approved one", "PT423", "schedule_approved"],
    ["an original schedule", "PT422", "not_a_version"],
    ["a refusal of the role", "42501", "failed"],
    ["a code of PostgREST itself", "PGRST301", "failed"],
    ["no code at all", undefined, "failed"],
  ])("reads %s (%s)", (_label, code, kind) => {
    expect(classifyDiscardFailure(code)).toStrictEqual({ kind });
  });
});

describe("VERSION_MESSAGES", () => {
  it("has a message for every refusal of the version routes", () => {
    expect(Object.keys(VERSION_MESSAGES).sort()).toStrictEqual([
      "not_a_version",
      "not_found",
      "schedule_approved",
      "schedule_changed",
      "version_draft_exists",
    ]);
    for (const message of Object.values(VERSION_MESSAGES)) {
      expect(message.trim().length).toBeGreaterThan(0);
    }
  });
});

import { isUuid } from "@/lib/postgrest";
import { compareText } from "@/lib/services/schedule";
import type { ApprovalSnapshotShift, ScheduleVersion, Shift, ShiftInput } from "@/types";

// The versions of one schedule (S-12) outside the database: which version of a series holds, what the planner may do with
// the one on the screen, which shifts of the dictionary have changed since the current one was approved and what a refusal
// of the database means. Pure functions; the database enforces the rules of who may make and drop a version on its own.

/** The Polish messages of the refusals of the version routes, one place for their codes and the hook of the page. */
export const VERSION_MESSAGES = {
  not_found: "Nie znaleziono tego grafiku. Wróć do listy grafików i spróbuj ponownie.",
  version_draft_exists: "Szkic nowej wersji tego grafiku już istnieje.",
  schedule_changed: "Ten grafik nie jest już obowiązującą wersją, więc nie można z niego utworzyć nowej.",
  schedule_approved: "Ta wersja jest już zatwierdzona i nie można jej odrzucić.",
  not_a_version: "Odrzucić można tylko szkic nowej wersji, a nie pierwotny grafik.",
} as const;

/** What a series holds, seen from one of its versions. */
export interface VersionsOverview {
  /** The approved version with the highest number, the one the employees get; null while nothing is approved. */
  current: ScheduleVersion | null;
  /** The draft of the series, of which it holds one at most. */
  draft: ScheduleVersion | null;
  /** The current version when the viewed one is approved and below it, otherwise null. */
  supersededBy: ScheduleVersion | null;
  /** The approved version with the highest number below that of the viewed one, or null. */
  previous: ScheduleVersion | null;
  /** True when a new version may be made from the viewed one: it is the current one and there is no draft. */
  canCreate: boolean;
  /** True when the viewed one may be discarded: a draft that is a new version (2 and up). */
  canDiscard: boolean;
}

/**
 * Reads the versions of one series from the side of the version `id`. For an `id` that is not among them nothing is said
 * about a viewed version and nothing is offered. The result does not depend on the order of `versions`.
 */
export function describeVersions(versions: readonly ScheduleVersion[], id: string): VersionsOverview {
  // The highest number first. A series holds each number once; the id only fixes the order of a list that does not.
  const sorted = [...versions].sort((a, b) => b.version - a.version || compareText(a.id, b.id));
  const approved = sorted.filter((version) => version.status === "approved");
  const viewed = sorted.find((version) => version.id === id);
  const current = approved.at(0) ?? null;
  const draft = sorted.find((version) => version.status === "draft") ?? null;
  const isSuperseded = viewed?.status === "approved" && current !== null && current.version > viewed.version;
  return {
    current,
    draft,
    supersededBy: isSuperseded ? current : null,
    previous: viewed ? (approved.find((version) => version.version < viewed.version) ?? null) : null,
    canCreate: current?.id === id && draft === null,
    canDiscard: viewed?.status === "draft" && viewed.version >= 2,
  };
}

/** A shift whose name or hours today are not those the current version was approved with. */
export interface ChangedShift {
  shiftId: string;
  /** As the current version was approved. */
  before: ShiftInput;
  /** As the dictionary holds it today. */
  after: ShiftInput;
}

const shiftData = ({ name, startMinute, endMinute }: ShiftInput): ShiftInput => ({ name, startMinute, endMinute });

const isSameShift = (a: ShiftInput, b: ShiftInput): boolean =>
  a.name === b.name && a.startMinute === b.startMinute && a.endMinute === b.endMinute;

/**
 * The shifts that are both in `snapshot` (the copy made by the approval of the current version) and among `usedShiftIds`
 * (the shifts of the draft; repeats count once) and that the dictionary `current` now holds with another name or other
 * hours. A shift added to the draft or taken out of it is no change of the dictionary and is left out. Ordered by the
 * approved start, name and end, then by id, whatever the order of the input.
 */
export function changedShifts(
  snapshot: readonly ApprovalSnapshotShift[],
  current: readonly Pick<Shift, "id" | "name" | "startMinute" | "endMinute">[],
  usedShiftIds: readonly string[],
): ChangedShift[] {
  const used = new Set(usedShiftIds);
  const today = new Map(current.map((shift) => [shift.id, shift]));
  return snapshot
    .flatMap((approved): ChangedShift[] => {
      const live = used.has(approved.shiftId) ? today.get(approved.shiftId) : undefined;
      return live === undefined || isSameShift(approved, live)
        ? []
        : [{ shiftId: approved.shiftId, before: shiftData(approved), after: shiftData(live) }];
    })
    .sort(
      (a, b) =>
        a.before.startMinute - b.before.startMinute ||
        compareText(a.before.name, b.before.name) ||
        a.before.endMinute - b.before.endMinute ||
        compareText(a.shiftId, b.shiftId),
    );
}

// What create_schedule_version and discard_schedule_version raise, as PostgREST reports it.
const NOT_FOUND = "PT404";
const DRAFT_EXISTS = "PT409";
const NOT_CURRENT = "PT412";
const NOT_A_VERSION = "PT422";
const APPROVED = "PT423";

/** What a failed creation of a version means; `version_draft_exists` carries the id of the draft the series has. */
export type VersionFailure =
  | { kind: "not_found" }
  | { kind: "version_draft_exists"; id: string }
  | { kind: "schedule_changed" }
  | { kind: "failed" };

/**
 * Reads the code and the details of the PostgREST error of `create_schedule_version`. A PT409 is `version_draft_exists`
 * only when its details are a UUID, the id of the draft the page is to open; without one it is `failed`, like any code
 * this does not know. PT412 (the schedule is not the current version of its series) means the page holds old data.
 */
export function classifyVersionFailure(code: string | undefined, details: string | null | undefined): VersionFailure {
  if (code === NOT_FOUND) {
    return { kind: "not_found" };
  }
  if (code === NOT_CURRENT) {
    return { kind: "schedule_changed" };
  }
  if (code === DRAFT_EXISTS && typeof details === "string" && isUuid(details)) {
    return { kind: "version_draft_exists", id: details };
  }
  return { kind: "failed" };
}

/** What a failed discard of a version means. */
export type DiscardFailureKind = "not_found" | "schedule_approved" | "not_a_version" | "failed";

/** Reads the code of the PostgREST error of `discard_schedule_version`; a code this does not know is `failed`. */
export function classifyDiscardFailure(code: string | undefined): { kind: DiscardFailureKind } {
  switch (code) {
    case NOT_FOUND:
      return { kind: "not_found" };
    case APPROVED:
      return { kind: "schedule_approved" };
    case NOT_A_VERSION:
      return { kind: "not_a_version" };
    default:
      return { kind: "failed" };
  }
}

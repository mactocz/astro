// What a save of the assignment page did, as far as the browser can tell (a click in the grid and the approval), and what
// the planner is still to be told about the clicks.

/** `refused`: nothing was written, for sure. `unknown`: the database may hold the change. */
export type SaveOutcome = "saved" | "refused" | "unknown";

/** How long a save may go without an answer before the page gives it up, which makes it one without an answer. */
export const SAVE_TIMEOUT_MS = 30_000;

// The two answers with 503 that a route sends before it writes anything.
const REFUSED_UNAVAILABLE: readonly unknown[] = ["not_configured", "rules_unavailable"];

/**
 * What an answer says about the write. `errorCode` is the `error` of its body, or anything else when it has none. A request
 * without an answer is `unknown` and has nothing to pass here.
 */
export function classifySaveResponse(status: number, errorCode: unknown): SaveOutcome {
  if (status === 200) {
    return "saved";
  }
  if (status < 500) {
    return "refused";
  }
  return status === 503 && REFUSED_UNAVAILABLE.includes(errorCode) ? "refused" : "unknown";
}

/** What the planner is told about a click that was not confirmed, at most one for an entry (employee, day and shift). */
export interface ClickError {
  /** The `assignmentKey` of the entry. */
  key: string;
  /** The entry as the grid names it: the `aria-label` of its button. */
  name: string;
  message: string;
  /** True when the database may hold the change. */
  uncertain: boolean;
  /** Why the latest try of an uncertain entry was refused. */
  refusal?: string;
}

/**
 * The list with `error` for its entry: added at the end, or in place of the one that was there. An uncertain one stays
 * uncertain when a later try of the same entry is refused, because the refusal says nothing about the earlier request,
 * which may have written; it takes the reason of that refusal, so that the try is not silent. Only a success
 * (`withoutClickErrors`) or loading the page again settles it.
 */
export function withClickError(errors: readonly ClickError[], error: ClickError): readonly ClickError[] {
  const previous = errors.find(({ key }) => key === error.key);
  if (previous === undefined) {
    return [...errors, error];
  }
  const next = previous.uncertain && !error.uncertain ? { ...previous, refusal: error.message } : error;
  return errors.map((other) => (other === previous ? next : other));
}

/** The sentence of one entry: its name, what is known about it and, if so, why the latest try was refused. */
export function formatClickError({ name, message, refusal }: ClickError): string {
  const sentence = `${name}: ${message}`;
  return refusal === undefined ? sentence : `${sentence} Ostatnia próba: ${refusal}`;
}

/** The list without the errors of these entries; the same list when none of them has one. */
export function withoutClickErrors(errors: readonly ClickError[], keys: readonly string[]): readonly ClickError[] {
  const settled = new Set(keys);
  const rest = errors.filter(({ key }) => !settled.has(key));
  return rest.length === errors.length ? errors : rest;
}

export function hasUncertainError(errors: readonly ClickError[]): boolean {
  return errors.some(({ uncertain }) => uncertain);
}

/** Why nothing is approved or generated while the result of a click is unknown. */
export const UNCONFIRMED_SAVE_REASON =
  "Nie wiadomo, czy ostatni zapis się powiódł. Odśwież stronę albo kliknij ten wpis ponownie.";

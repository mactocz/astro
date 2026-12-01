import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { validateOwnAbsenceInput } from "@/lib/services/own-absence";
import type { OwnAbsenceEntry, OwnAbsenceField, OwnAbsenceFieldErrors, OwnAbsenceInput } from "@/types";

export type OwnAbsenceFormValues = Record<OwnAbsenceField, string>;

/**
 * A report the server did not store because the person already has absences on some of its days: those absences, and the
 * already validated value to send again once the person confirms.
 */
export interface PendingOverlap {
  absences: OwnAbsenceEntry[];
  value: OwnAbsenceInput;
}

const SESSION_ERROR = "Sesja wygasła lub brak uprawnień. Zaloguj się ponownie.";
// The leave requests and the other reports have a limit each; the answer is the same, so the type sent picks the words.
const LIMIT_ERROR =
  "Masz już 10 zgłoszeń trwających lub przyszłych, więcej nie można dodać. Usuń któreś z nich albo skontaktuj się z planistą.";
const REQUEST_LIMIT_ERROR =
  "Masz już 10 wniosków o urlop trwających lub przyszłych, więcej nie można dodać. Usuń któryś z nich albo skontaktuj się z planistą.";
const SAVE_ERROR = "Nie udało się zapisać zgłoszenia. Odśwież stronę, sprawdź listę i spróbuj ponownie.";

// A new report starts empty: the type is picked and the days are typed, so that nothing is reported by accident.
const EMPTY_VALUES: OwnAbsenceFormValues = { type: "", startDate: "", endDate: "" };

const FIELD_ORDER: readonly OwnAbsenceField[] = ["type", "startDate", "endDate"];

// Puts the keyboard focus on the first field with an error (the fields carry the field names as ids), so a screen reader
// starts there instead of staying silent on the button.
function focusFirstInvalid(errors: OwnAbsenceFieldErrors) {
  const field = FIELD_ORDER.find((name) => errors[name]);
  if (field) {
    document.getElementById(field)?.focus();
  }
}

// The `errors` of a 422 answer, or null when there are none or the body is not JSON.
async function readFieldErrors(response: Response): Promise<OwnAbsenceFieldErrors | null> {
  try {
    const body = (await response.json()) as { errors?: unknown } | null;
    return typeof body?.errors === "object" && body.errors !== null ? body.errors : null;
  } catch {
    return null;
  }
}

// The absences of a 409 `absence_overlaps` answer, or null for any other body: a 409 that lists nothing is no question to
// put to the person.
async function readOverlaps(response: Response): Promise<OwnAbsenceEntry[] | null> {
  try {
    const body = (await response.json()) as { error?: unknown; absences?: unknown } | null;
    return body?.error === "absence_overlaps" && Array.isArray(body.absences) && body.absences.length > 0
      ? (body.absences as OwnAbsenceEntry[])
      : null;
  } catch {
    return null;
  }
}

/**
 * State and submit handler of the form in which an employee reports an absence or asks for leave. The rules live in
 * `validateOwnAbsenceInput`, the same function the API route calls, so the form shows what the server would say; the server
 * still validates again. `today` is the day in Europe/Warsaw as the page was rendered, `YYYY-MM-DD`.
 */
export function useOwnAbsenceForm({ today }: { today: string }) {
  const [values, setValues] = useState(EMPTY_VALUES);
  const [fieldErrors, setFieldErrors] = useState<OwnAbsenceFieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Set when the server answered that the days overlap another absence; the form then asks for a confirmation. Any change
  // to a value clears it.
  const [overlap, setOverlap] = useState<PendingOverlap | null>(null);
  // The field errors of a refusal by the server. The fields are locked while the request runs, so the first field in
  // error can take the focus only once they are unlocked again.
  const refusedFields = useRef<OwnAbsenceFieldErrors | null>(null);

  useEffect(() => {
    if (!pending && refusedFields.current) {
      focusFirstInvalid(refusedFields.current);
      refusedFields.current = null;
    }
  }, [pending]);

  function setField(name: OwnAbsenceField, value: string) {
    setValues((prev) => ({ ...prev, [name]: value }));
    setOverlap(null);
    // "End before start" is reported on `endDate` but depends on both days, so editing the start clears it too.
    setFieldErrors((prev) => ({ ...prev, [name]: undefined, ...(name === "startDate" ? { endDate: undefined } : {}) }));
  }

  // `confirmOverlap` is true only when the person has confirmed a report that overlaps: the body then says so.
  async function save(value: OwnAbsenceInput, confirmOverlap = false) {
    setFieldErrors({});
    setServerError(null);
    setPending(true);
    // What to ask the person to confirm once this request is over. A retry leaves the old question on screen while it runs.
    let refused: PendingOverlap | null = null;
    try {
      const response = await fetch("/api/my-absences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(confirmOverlap ? { ...value, confirmOverlap: true } : value),
      });
      if (response.status === 201) {
        // Stays pending until the page is gone, so a second click cannot report twice. The page is loaded again with the new
        // absence on its list; `replace` keeps the sent form out of the history.
        window.location.replace("/my-absences");
        return;
      }
      if (response.status === 409) {
        const absences = await readOverlaps(response);
        if (absences) {
          refused = { absences, value };
        } else {
          setServerError(SAVE_ERROR);
        }
      } else if (response.status === 422) {
        const errors = await readFieldErrors(response);
        if (errors) {
          setFieldErrors(errors);
          refusedFields.current = errors;
        } else {
          setServerError(SAVE_ERROR);
        }
      } else if (response.status === 429) {
        setServerError(value.type === "vacation" ? REQUEST_LIMIT_ERROR : LIMIT_ERROR);
      } else {
        setServerError(response.status === 401 || response.status === 403 ? SESSION_ERROR : SAVE_ERROR);
      }
    } catch {
      setServerError(SAVE_ERROR);
    }
    setOverlap(refused);
    setPending(false);
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const validation = validateOwnAbsenceInput(values, today);
    if (!validation.ok) {
      setOverlap(null);
      setServerError(null);
      setFieldErrors(validation.errors);
      focusFirstInvalid(validation.errors);
      return;
    }
    await save(validation.value);
  }

  // The person confirmed: the value the server did not store goes again, this time with the confirmation.
  async function confirmOverlap() {
    if (pending || !overlap) {
      return;
    }
    await save(overlap.value, true);
  }

  function backToEditing() {
    setOverlap(null);
    // The button that was just used is gone with the question, so the focus goes to the first field.
    document.getElementById("type")?.focus();
  }

  return { values, fieldErrors, serverError, pending, overlap, setField, submit, confirmOverlap, backToEditing };
}

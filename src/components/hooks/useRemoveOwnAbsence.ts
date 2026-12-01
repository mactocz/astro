import { useState } from "react";

const SESSION_ERROR = "Sesja wygasła lub brak uprawnień. Zaloguj się ponownie.";
const NOT_REMOVABLE_ERROR = "Tego wpisu nie można już usunąć. Odśwież stronę.";
const REMOVE_ERROR = "Nie udało się usunąć nieobecności. Spróbuj ponownie.";

// True for the body of a 409 `not_removable`; false for anything else, a body that is not JSON included.
async function saysNotRemovable(response: Response): Promise<boolean> {
  try {
    const body = (await response.json()) as { error?: unknown } | null;
    return body?.error === "not_removable";
  } catch {
    return false;
  }
}

/**
 * State and handlers of the button with which an employee removes a report or a leave request of their own. Removing takes
 * two steps: the first click only asks (`confirming`), the second one sends `DELETE`. A row that is already gone also
 * answers 200, so the person gets the list without it either way.
 */
export function useRemoveOwnAbsence({ absenceId }: { absenceId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function askConfirmation() {
    setError(null);
    setConfirming(true);
  }

  function cancel() {
    if (pending) {
      return;
    }
    setError(null);
    setConfirming(false);
  }

  async function confirm() {
    if (pending) {
      return;
    }
    setError(null);
    setPending(true);
    try {
      const response = await fetch(`/api/my-absences?id=${encodeURIComponent(absenceId)}`, { method: "DELETE" });
      if (response.status === 200) {
        // Stays pending until the page is gone, so a second click cannot send a second request.
        window.location.replace("/my-absences");
        return;
      }
      if (response.status === 409 && (await saysNotRemovable(response))) {
        setError(NOT_REMOVABLE_ERROR);
      } else {
        setError(response.status === 401 || response.status === 403 ? SESSION_ERROR : REMOVE_ERROR);
      }
    } catch {
      setError(REMOVE_ERROR);
    }
    setPending(false);
  }

  return { confirming, pending, error, askConfirmation, cancel, confirm };
}

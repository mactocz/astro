import { useState } from "react";
import type { LeaveDecision } from "@/types";

// A session that ran out or lost its role stores nothing.
const SESSION_ERROR = "Sesja wygasła lub brak uprawnień. Zaloguj się ponownie.";
// The two answers of the route that say something about the request itself; anything else leaves it open whether the
// decision was stored.
const ALREADY_DECIDED_ERROR = "Ten wniosek jest już rozpatrzony. Odśwież stronę.";
const GONE_ERROR = "Tego wniosku już nie ma: pracownik mógł go wycofać. Odśwież stronę.";
const DECISION_ERROR = "Nie udało się zapisać decyzji. Odśwież stronę i sprawdź status.";

function failureMessage(status: number): string {
  if (status === 401 || status === 403) {
    return SESSION_ERROR;
  }
  if (status === 409) {
    return ALREADY_DECIDED_ERROR;
  }
  return status === 404 ? GONE_ERROR : DECISION_ERROR;
}

/**
 * State and handlers of the two buttons that decide about a leave request (S-15). Deciding takes two steps: the first
 * click only asks (`asked`), the second one sends `POST /api/absences/<id>/decision`. A decision is final, so after a 200
 * the page is loaded again and shows the request as decided.
 */
export function useLeaveDecision({ absenceId }: { absenceId: string }) {
  const [asked, setAsked] = useState<LeaveDecision | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function ask(decision: LeaveDecision) {
    setError(null);
    setAsked(decision);
  }

  function cancel() {
    if (pending) {
      return;
    }
    setError(null);
    setAsked(null);
  }

  async function confirm() {
    if (pending || asked === null) {
      return;
    }
    setError(null);
    setPending(true);
    try {
      const response = await fetch(`/api/absences/${absenceId}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: asked }),
      });
      if (response.status === 200) {
        // Stays pending until the page is gone, so a second click cannot send a second request.
        window.location.replace(`/absences/${absenceId}`);
        return;
      }
      setError(failureMessage(response.status));
    } catch {
      setError(DECISION_ERROR);
    }
    setPending(false);
  }

  return { asked, pending, error, ask, cancel, confirm };
}

import { useState } from "react";
import type { useReconcile } from "@/components/hooks/useReconcile";
import { APPROVAL_MESSAGES, type ApprovalRequest } from "@/lib/services/approval";
import { classifySaveResponse, SAVE_TIMEOUT_MS } from "@/lib/services/save-outcome";

const SESSION_ERROR = "Sesja wygasła lub brak uprawnień. Zaloguj się ponownie.";
const NOT_FOUND_ERROR = "Nie znaleziono tego grafiku. Wróć do listy grafików i spróbuj ponownie.";
const APPROVE_ERROR = "Nie udało się zatwierdzić grafiku. Spróbuj ponownie.";
// For an approval that may have reached the database, when the page cannot be loaded again to see.
const UNCONFIRMED_APPROVAL = "Nie wiadomo, czy grafik został zatwierdzony.";

/** What went wrong; `reload` says that the page holds old data and only loading it again helps. */
export interface ApprovalFailure {
  message: string;
  reload: boolean;
}

async function errorCode(response: Response): Promise<unknown> {
  try {
    const body = (await response.json()) as { error?: unknown } | null;
    return body?.error ?? null;
  } catch {
    return null;
  }
}

/**
 * The approval of a schedule from the assignment page (S-08): whether the confirmation is open, the request and what it
 * answered. On success, and when the schedule turns out to be approved already, the page is loaded again and comes back
 * read only. A 409 about the findings or the data means that the page holds old data (the findings are counted from what
 * was loaded), so it asks for a reload instead of trying again. When nobody knows whether the server approved (no answer,
 * or a 5xx that does not say), `reconcile` loads the page again; if it cannot, `unconfirmed` stays set until it is loaded.
 */
export function useApproval(scheduleId: string, reconcile: Pick<ReturnType<typeof useReconcile>, "report" | "settle">) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ApprovalFailure | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);

  function ask() {
    setFailure(null);
    setOpen(true);
  }

  function cancel() {
    setOpen(false);
  }

  function reload() {
    window.location.replace(`/schedules/${scheduleId}/assign`);
  }

  async function approve(request: ApprovalRequest) {
    setPending(true);
    setFailure(null);
    // Stays null when nobody knows what the server did.
    let next: ApprovalFailure | null = null;
    try {
      const response = await fetch(`/api/schedules/${scheduleId}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
      });
      if (response.status === 200) {
        // Stays pending until the page is gone.
        reload();
        return;
      }
      const code = response.status === 409 || response.status === 503 ? await errorCode(response) : null;
      if (code === "schedule_approved") {
        reload();
        return;
      }
      if (classifySaveResponse(response.status, code) === "refused") {
        if (code === "critical_violations" || code === "confirmation_required" || code === "schedule_changed") {
          next = { message: APPROVAL_MESSAGES[code], reload: true };
        } else if (code === "rules_unavailable") {
          next = { message: APPROVAL_MESSAGES.rules_unavailable, reload: false };
        } else if (response.status === 401 || response.status === 403) {
          next = { message: SESSION_ERROR, reload: false };
        } else {
          next = { message: response.status === 404 ? NOT_FOUND_ERROR : APPROVE_ERROR, reload: false };
        }
      }
    } catch {
      // The request may have reached the server.
    }
    if (next === null) {
      // Stays pending while the server is asked, and until the page is gone when it answers.
      reconcile.report();
      if (await reconcile.settle()) {
        return;
      }
      setUnconfirmed(true);
      next = { message: UNCONFIRMED_APPROVAL, reload: true };
    }
    setPending(false);
    setOpen(false);
    setFailure(next);
  }

  return { open, pending, failure, unconfirmed, ask, cancel, approve, reload };
}

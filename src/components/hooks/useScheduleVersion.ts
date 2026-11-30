import { useState } from "react";
import { VERSION_MESSAGES } from "@/lib/services/schedule-version";

const SESSION_ERROR = "Sesja wygasła lub brak uprawnień. Zaloguj się ponownie.";
const CREATE_ERROR = "Nie udało się utworzyć nowej wersji. Spróbuj ponownie.";
const DISCARD_ERROR = "Nie udało się odrzucić szkicu wersji. Spróbuj ponownie.";

/** What went wrong; `reload` says that the page holds old data and only loading it again helps. */
export interface VersionFailure {
  message: string;
  reload: boolean;
}

interface AnswerBody {
  id?: unknown;
  error?: unknown;
}

// The body of an answer of a version route, or an empty one when it is not JSON.
async function readBody(response: Response): Promise<AnswerBody> {
  try {
    return ((await response.json()) as AnswerBody | null) ?? {};
  } catch {
    return {};
  }
}

/**
 * The two actions on the versions of a schedule (S-12) from the assignment page. Making a version asks nothing first: a
 * draft changes nothing for anybody and can be discarded. A draft that was made and one the series has already both open
 * the assignment page of that draft, so a double click or a lost answer ends in the same place. Discarding takes two
 * steps: the first click only asks (`confirming`), the second one sends `DELETE`.
 */
export function useScheduleVersion(scheduleId: string) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<VersionFailure | null>(null);

  function reload() {
    window.location.replace(`/schedules/${scheduleId}/assign`);
  }

  async function create() {
    if (pending) {
      return;
    }
    setFailure(null);
    setPending(true);
    let next: VersionFailure = { message: CREATE_ERROR, reload: false };
    try {
      const response = await fetch(`/api/schedules/${scheduleId}/versions`, { method: "POST" });
      const body = await readBody(response);
      const draftExists = response.status === 409 && body.error === "version_draft_exists";
      if ((response.status === 201 || draftExists) && typeof body.id === "string") {
        // Stays pending until the page is gone.
        window.location.assign(`/schedules/${body.id}/assign`);
        return;
      }
      if (response.status === 409 && body.error === "schedule_changed") {
        next = { message: VERSION_MESSAGES.schedule_changed, reload: true };
      } else if (response.status === 401 || response.status === 403) {
        next = { message: SESSION_ERROR, reload: false };
      } else if (response.status === 404) {
        next = { message: VERSION_MESSAGES.not_found, reload: false };
      }
    } catch {
      // The request may have reached the server; asking again then names the draft there is, which opens.
    }
    setPending(false);
    setFailure(next);
  }

  function askDiscard() {
    setFailure(null);
    setConfirming(true);
  }

  function cancelDiscard() {
    if (pending) {
      return;
    }
    setFailure(null);
    setConfirming(false);
  }

  async function discard() {
    if (pending) {
      return;
    }
    setFailure(null);
    setPending(true);
    let next: VersionFailure = { message: DISCARD_ERROR, reload: false };
    try {
      const response = await fetch(`/api/schedules/${scheduleId}`, { method: "DELETE" });
      // 404: the draft is gone already (discarded elsewhere, or the answer to an earlier request got lost).
      if (response.status === 200 || response.status === 404) {
        // Stays pending until the page is gone. The page of the discarded draft is no use any more, so `replace` keeps it
        // out of the history.
        window.location.replace("/schedules");
        return;
      }
      if (response.status === 409) {
        const { error } = await readBody(response);
        if (error === "schedule_approved" || error === "not_a_version") {
          next = { message: VERSION_MESSAGES[error], reload: true };
        }
      } else if (response.status === 401 || response.status === 403) {
        next = { message: SESSION_ERROR, reload: false };
      }
    } catch {
      // The request may have reached the server; trying again then answers 404, which leads to the list.
    }
    setPending(false);
    setFailure(next);
  }

  return { confirming, pending, failure, create, askDiscard, cancelDiscard, discard, reload };
}

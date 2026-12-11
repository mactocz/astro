import { useRef, useState } from "react";

const CHECK_TIMEOUT_MS = 10_000;

/** `checking`: a result is unknown and the server is being asked. `unreachable`: it did not answer with the page. */
export type ReconcileState = "ok" | "checking" | "unreachable";

/**
 * What the assignment page does after a save whose result is unknown, for a click in the grid and for the approval alike:
 * it asks whether the page itself answers and, if so, loads it again, so that it shows what the database holds. Without
 * that answer it stays and the caller says that it does not know, instead of ending on the error page of the browser.
 */
export function useReconcile(scheduleId: string) {
  const [state, setState] = useState<ReconcileState>("ok");
  // Set by `report` and taken by `settle`: a reported result that has not been checked yet.
  const due = useRef(false);
  const url = `/schedules/${scheduleId}/assign`;

  function reload() {
    window.location.replace(url);
  }

  /** Reports an unknown result. From now on nothing new is to be started. */
  function report() {
    due.current = true;
    setState("checking");
  }

  /**
   * To be called when no save is in flight, because loading the page again would cut it off. Checks what was reported, if
   * anything. Resolves with true when the page is being loaded again.
   */
  async function settle(): Promise<boolean> {
    if (!due.current) {
      return false;
    }
    due.current = false;
    try {
      const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
      if (response.ok) {
        reload();
        return true;
      }
    } catch {
      // No answer, or none in time.
    }
    setState("unreachable");
    return false;
  }

  return { state, report, settle, reload };
}

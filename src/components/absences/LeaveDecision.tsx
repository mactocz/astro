import { useEffect, useId, useRef } from "react";
import { CircleAlert } from "lucide-react";
import { useLeaveDecision } from "@/components/hooks/useLeaveDecision";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { LeaveDecision as Decision } from "@/types";

interface Props {
  absenceId: string;
  /** Names the request in the question: the person, the type and the days. */
  summary: string;
  /** What the page found in the schedules, or null when it could not check: the request cannot be accepted then. */
  impact: { collisionCount: number; truncated: boolean } | null;
}

// The id of the sentence of the page that says why a request cannot be accepted while the impact is not checked.
const UNCHECKED_NOTE_ID = "impact-unchecked";
const FINAL = "Decyzji nie można cofnąć, a wniosku nie będzie można zmienić ani usunąć.";

const acceptClass = "rounded-lg bg-purple-600 px-4 py-2 font-medium text-white transition-colors hover:bg-purple-500";
const rejectClass =
  "rounded-lg border-red-400/40 bg-red-500/10 px-4 py-2 text-red-200 hover:bg-red-500/20 hover:text-red-100";
const confirmRejectClass = "rounded-lg bg-red-600 px-4 py-2 font-medium text-white transition-colors hover:bg-red-500";
const pendingClass = "aria-disabled:pointer-events-none aria-disabled:opacity-50";

export default function LeaveDecision({ absenceId, summary, impact }: Props) {
  const { asked, pending, error, ask, cancel, confirm } = useLeaveDecision({ absenceId });
  const questionId = useId();
  const acceptRef = useRef<HTMLButtonElement>(null);
  const rejectRef = useRef<HTMLButtonElement>(null);
  const lastAsked = useRef<Decision | null>(null);

  // Taking the question back gives the focus back to the button that asked it, which is not in the page while the question
  // is.
  useEffect(() => {
    if (asked === null && lastAsked.current !== null) {
      (lastAsked.current === "approved" ? acceptRef : rejectRef).current?.focus();
    }
    lastAsked.current = asked;
  }, [asked]);

  if (asked === null) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Button
          ref={acceptRef}
          type="button"
          disabled={impact === null}
          aria-describedby={impact === null ? UNCHECKED_NOTE_ID : undefined}
          onClick={() => {
            ask("approved");
          }}
          className={acceptClass}
        >
          Zaakceptuj
        </Button>
        <Button
          ref={rejectRef}
          type="button"
          variant="outline"
          onClick={() => {
            ask("rejected");
          }}
          className={rejectClass}
        >
          Odrzuć
        </Button>
      </div>
    );
  }

  const accepting = asked === "approved";
  // Only a checked impact opens the question about accepting, so the count is there to be named.
  const collisions = impact
    ? ` Kolidujące zmiany: ${impact.collisionCount}.${impact.truncated ? " Nie sprawdzono wszystkich grafików." : ""}`
    : "";
  const question = accepting
    ? `Zaakceptować wniosek: ${summary}?${collisions} Przypisania zostają w grafikach. ${FINAL}`
    : `Odrzucić wniosek: ${summary}? ${FINAL}`;
  const confirmLabel = accepting ? "Tak, zaakceptuj" : "Tak, odrzuć";

  return (
    <div
      role="group"
      aria-labelledby={questionId}
      className={cn(
        "rounded-xl border p-4",
        accepting ? "border-purple-400/30 bg-purple-900/20" : "border-red-400/30 bg-red-900/20",
      )}
    >
      <p id={questionId} className="text-sm break-words text-white">
        {question}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {/* The safe answer has the focus, so that Enter right after the question does not decide anything. While the request
            is on its way the buttons only look disabled (aria-disabled): a really disabled button would drop the focus. */}
        <Button
          type="button"
          variant="outline"
          autoFocus
          aria-disabled={pending ? true : undefined}
          onClick={cancel}
          className={cn(
            "rounded-lg border-white/20 bg-white/10 px-4 py-2 text-white hover:bg-white/20 hover:text-white",
            pendingClass,
          )}
        >
          Anuluj
        </Button>
        <Button
          type="button"
          aria-disabled={pending ? true : undefined}
          onClick={() => {
            void confirm();
          }}
          className={cn(accepting ? acceptClass : confirmRejectClass, pendingClass)}
        >
          {pending ? "Zapisywanie..." : confirmLabel}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="mt-3 flex items-start gap-1 text-xs text-red-300">
          <CircleAlert className="mt-0.5 size-3 shrink-0" />
          {error}
        </p>
      ) : null}
    </div>
  );
}

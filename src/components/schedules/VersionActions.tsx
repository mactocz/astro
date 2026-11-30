import { useEffect, useId, useRef } from "react";
import { ServerError } from "@/components/auth/ServerError";
import { useScheduleVersion } from "@/components/hooks/useScheduleVersion";
import { Button } from "@/components/ui/button";

interface Props {
  /** The schedule on the screen: the one to make a new version of, or the draft to discard. */
  scheduleId: string;
  /** Its number, which the question before a discard names. */
  version: number;
  /** What the page offers for this schedule (S-12): a new version of it, or discarding it. */
  action: "create" | "discard";
}

const outlineButtonClass =
  "rounded-lg border-white/20 bg-white/10 px-4 py-2 text-white hover:bg-white/20 hover:text-white aria-disabled:pointer-events-none aria-disabled:opacity-50";

export default function VersionActions({ scheduleId, version, action }: Props) {
  const { confirming, pending, failure, create, askDiscard, cancelDiscard, discard, reload } =
    useScheduleVersion(scheduleId);
  const questionId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);

  // Taking the question back gives the focus back to the button that asked it, which is not in the page while the question
  // is.
  useEffect(() => {
    if (wasConfirming.current && !confirming) {
      triggerRef.current?.focus();
    }
    wasConfirming.current = confirming;
  }, [confirming]);

  // The page holds old data: nothing here can be done with it any more, only loading it again.
  if (failure?.reload) {
    return (
      <div className="space-y-2">
        <ServerError message={failure.message} />
        <Button type="button" variant="outline" autoFocus onClick={reload} className={outlineButtonClass}>
          Odśwież stronę
        </Button>
      </div>
    );
  }

  // While a request is on its way the buttons only look disabled (aria-disabled): a really disabled button would drop the
  // focus. The hook ignores a click in the meantime.
  if (action === "create") {
    return (
      <div className="space-y-2">
        <Button
          type="button"
          aria-disabled={pending ? true : undefined}
          onClick={() => {
            void create();
          }}
          className="rounded-lg bg-purple-600 px-4 py-2 font-medium text-white transition-colors hover:bg-purple-500 aria-disabled:pointer-events-none aria-disabled:opacity-50"
        >
          {pending ? "Tworzenie..." : "Utwórz nową wersję"}
        </Button>
        <ServerError message={failure?.message ?? null} />
      </div>
    );
  }

  if (!confirming) {
    return (
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        onClick={askDiscard}
        className="rounded-lg border-red-400/40 bg-red-500/10 px-4 py-2 text-red-200 hover:bg-red-500/20 hover:text-red-100"
      >
        Odrzuć szkic wersji
      </Button>
    );
  }

  return (
    <div role="group" aria-labelledby={questionId} className="rounded-xl border border-red-400/30 bg-red-900/20 p-4">
      <p id={questionId} className="text-sm text-red-100">
        {`Odrzucić szkic wersji ${version}? Obowiązująca wersja zostaje bez zmian. Tego nie można cofnąć.`}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {/* The safe answer has the focus, so that Enter right after the question does not remove anything. */}
        <Button
          type="button"
          variant="outline"
          autoFocus
          aria-disabled={pending ? true : undefined}
          onClick={cancelDiscard}
          className={outlineButtonClass}
        >
          Anuluj
        </Button>
        <Button
          type="button"
          aria-disabled={pending ? true : undefined}
          onClick={() => {
            void discard();
          }}
          className="rounded-lg bg-red-600 px-4 py-2 font-medium text-white transition-colors hover:bg-red-500 aria-disabled:pointer-events-none aria-disabled:opacity-50"
        >
          {pending ? "Odrzucanie..." : "Tak, odrzuć"}
        </Button>
      </div>
      {failure ? (
        <div className="mt-3">
          <ServerError message={failure.message} />
        </div>
      ) : null}
    </div>
  );
}

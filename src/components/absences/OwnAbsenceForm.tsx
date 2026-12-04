import { CalendarDays, CircleAlert, TriangleAlert } from "lucide-react";
import { FormField } from "@/components/auth/FormField";
import { ServerError } from "@/components/auth/ServerError";
import { useOwnAbsenceForm } from "@/components/hooks/useOwnAbsenceForm";
import { Button } from "@/components/ui/button";
import { describeOwnAbsence, OWN_ABSENCE_TYPES } from "@/lib/services/own-absence";
import { SCHEDULE_MAX_DATE } from "@/lib/services/schedule";
import { cn } from "@/lib/utils";

interface Props {
  /** The day in Europe/Warsaw, `YYYY-MM-DD`: the earliest day a report may start on. */
  today: string;
}

const hintClass = "text-muted-foreground mt-1 text-xs";
const TYPE_ERROR_ID = "type-error";
const TYPE_HINT_ID = "own-absence-type-hint";
const DATE_HINT_ID = "own-absence-date-hint";
const DATE_HINT = "Możesz zgłosić nieobecność zaczynającą się najwcześniej dzisiaj. Wcześniejszą wpisze planista.";

// What the form says depends on whether what is picked works at once (a report) or waits for a decision (a leave request).
// With nothing picked it reads like a report, with a hint that tells the two apart.
const REPORT_TEXTS = {
  typeHint:
    "Zwolnienie lekarskie (L4) i inna nieobecność działają od razu. Urlop to wniosek, który czeka na decyzję planisty.",
  submit: "Zgłoś nieobecność",
  overlapQuestion: "Masz już nieobecność w tych dniach. Czy na pewno chcesz zgłosić kolejną?",
  confirm: "Zgłoś mimo to",
};
const REQUEST_TEXTS: typeof REPORT_TEXTS = {
  typeHint: "Wniosek o urlop czeka na decyzję planisty. Do tego czasu ma status „Wnioskowana”.",
  submit: "Złóż wniosek o urlop",
  overlapQuestion: "Masz już nieobecność w tych dniach. Czy na pewno chcesz złożyć wniosek?",
  confirm: "Złóż mimo to",
};

export default function OwnAbsenceForm({ today }: Props) {
  const form = useOwnAbsenceForm({ today });
  const { values, fieldErrors, serverError, pending, overlap } = form;
  const typeDescribedBy = [fieldErrors.type ? TYPE_ERROR_ID : undefined, TYPE_HINT_ID].filter(Boolean).join(" ");
  // A change of a value takes the overlap question back, so the question is always about the type picked here.
  const texts = values.type === "vacation" ? REQUEST_TEXTS : REPORT_TEXTS;

  return (
    <form className="space-y-4" onSubmit={form.submit} noValidate>
      {/* Locked while a request is on its way, so that what the answer is about is still what the fields say. */}
      <fieldset disabled={pending} className="min-w-0 space-y-4">
        <div>
          <label htmlFor="type" className="text-muted-foreground mb-1 block text-sm">
            Rodzaj nieobecności
          </label>
          {/* A native list, like those of the planner's forms: it works with the keyboard and on a phone. */}
          <select
            id="type"
            name="type"
            value={values.type}
            onChange={(e) => {
              form.setField("type", e.target.value);
            }}
            aria-invalid={fieldErrors.type ? true : undefined}
            aria-describedby={typeDescribedBy}
            className={cn(
              "bg-secondary text-foreground w-full rounded-lg border px-3 py-2 scheme-dark transition-colors focus-visible:ring-2 focus-visible:outline-hidden",
              fieldErrors.type
                ? "border-destructive/60 focus-visible:ring-destructive"
                : "border-input focus-visible:ring-ring",
            )}
          >
            <option value="">Wybierz rodzaj nieobecności</option>
            {OWN_ABSENCE_TYPES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {fieldErrors.type ? (
            <p id={TYPE_ERROR_ID} role="alert" className="text-destructive mt-1 flex items-start gap-1 text-xs">
              <CircleAlert className="mt-0.5 size-3 shrink-0" />
              {fieldErrors.type}
            </p>
          ) : null}
          <p id={TYPE_HINT_ID} className={hintClass}>
            {texts.typeHint}
          </p>
        </div>

        <div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="startDate"
              type="date"
              label="Data początku"
              value={values.startDate}
              onChange={(value) => {
                form.setField("startDate", value);
              }}
              error={fieldErrors.startDate}
              min={today}
              max={SCHEDULE_MAX_DATE}
              describedBy={DATE_HINT_ID}
              icon={<CalendarDays className="size-4" />}
            />
            <FormField
              id="endDate"
              type="date"
              label="Data końca"
              value={values.endDate}
              onChange={(value) => {
                form.setField("endDate", value);
              }}
              error={fieldErrors.endDate}
              min={today}
              max={SCHEDULE_MAX_DATE}
              describedBy={DATE_HINT_ID}
              icon={<CalendarDays className="size-4" />}
            />
          </div>
          {/* Not the `hint` of a field, which a field hides while it shows an error. */}
          <p id={DATE_HINT_ID} className={hintClass}>
            {DATE_HINT}
          </p>
        </div>
      </fieldset>

      <ServerError message={serverError} />

      {overlap ? (
        // A warning, not an error: nothing is wrong with the form, the report only needs a yes. Only the sentence is the
        // alert, so a screen reader does not read the list and the buttons out with it; the safe button takes the focus.
        <div className="border-warning/20 bg-warning/10 text-warning-foreground space-y-3 rounded-xl border px-4 py-3 text-sm">
          <p role="alert" className="flex items-start gap-2">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {texts.overlapQuestion}
          </p>
          <ul className="space-y-2">
            {overlap.absences.map((absence, index) => {
              const { type, days, status, source } = describeOwnAbsence(absence);
              return (
                // Two absences may be alike in every field, and the list does not change once it is shown.
                <li key={index} className="border-warning/20 rounded-lg border px-3 py-2 break-words">
                  <span className="block font-medium">{type}</span>
                  <span className="block">{days}</span>
                  <span className="block text-xs">{`${status}. ${source}.`}</span>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              disabled={pending}
              onClick={form.confirmOverlap}
              className="bg-warning text-background hover:bg-warning/90 rounded-lg"
            >
              {pending ? "Wysyłanie..." : texts.confirm}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={form.backToEditing}
              autoFocus
              className="border-input bg-secondary text-foreground hover:bg-accent hover:text-accent-foreground rounded-lg"
            >
              Wróć do edycji
            </Button>
          </div>
        </div>
      ) : (
        <Button type="submit" disabled={pending} className="w-full rounded-lg sm:w-auto">
          {pending ? "Wysyłanie..." : texts.submit}
        </Button>
      )}
    </form>
  );
}

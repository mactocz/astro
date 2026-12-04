import type { InputHTMLAttributes, ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

// The field of the whole app. The focus is a ring; `outline-hidden` keeps an outline for the high contrast mode of a
// system, which drops the shadow a ring is drawn with.
const inputBase =
  "w-full rounded-lg bg-secondary border px-3 py-2 pl-10 text-foreground placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-2 transition-colors scheme-dark";

interface FormFieldProps {
  id: string;
  name?: string;
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  hint?: ReactNode;
  icon?: ReactNode;
  endContent?: ReactNode;
  maxLength?: number;
  /** The range of a date or number input, as the input's `min` and `max` attributes (a date as `YYYY-MM-DD`). */
  min?: string;
  max?: string;
  inputMode?: InputHTMLAttributes<HTMLInputElement>["inputMode"];
  autoComplete?: InputHTMLAttributes<HTMLInputElement>["autoComplete"];
  /** The value stays visible and is sent with the form, but cannot be edited. */
  readOnly?: boolean;
  /** Id of an element outside the field that describes it (a list of rules, say); it joins the error in aria-describedby. */
  describedBy?: string;
}

export function FormField({
  id,
  name,
  label,
  type = "text",
  value,
  onChange,
  placeholder,
  error,
  hint,
  icon,
  endContent,
  maxLength,
  min,
  max,
  inputMode,
  autoComplete,
  readOnly,
  describedBy,
}: FormFieldProps) {
  const errorId = `${id}-error`;
  const describedByIds = [error ? errorId : undefined, describedBy].filter(Boolean).join(" ");
  return (
    <div>
      <label htmlFor={id} className="text-muted-foreground mb-1 block text-sm">
        {label}
      </label>
      <div className="relative">
        {icon ? (
          <span className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2">{icon}</span>
        ) : null}
        <input
          id={id}
          name={name ?? id}
          type={type}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
          }}
          placeholder={placeholder}
          maxLength={maxLength}
          min={min}
          max={max}
          inputMode={inputMode}
          autoComplete={autoComplete}
          readOnly={readOnly}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedByIds || undefined}
          className={cn(
            inputBase,
            !icon && "pl-3",
            // Room for what sits on the right end of the field, so that the text does not run under it.
            Boolean(endContent) && "pr-10",
            error ? "border-destructive/60 focus-visible:ring-destructive" : "border-input focus-visible:ring-ring",
            readOnly && "bg-muted text-muted-foreground cursor-not-allowed",
          )}
        />
        {endContent}
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-destructive mt-1 flex items-center gap-1 text-xs">
          <CircleAlert className="size-3" />
          {error}
        </p>
      ) : (
        hint
      )}
    </div>
  );
}

import { describe, expect, it } from "vitest";
import absenceForm from "@/components/absences/AbsenceForm.tsx?raw";
import ownAbsenceForm from "@/components/absences/OwnAbsenceForm.tsx?raw";
import appHeader from "@/components/AppHeader.astro?raw";
import authCard from "@/components/auth/AuthCard.astro?raw";
import formField from "@/components/auth/FormField.tsx?raw";
import passwordToggle from "@/components/auth/PasswordToggle.tsx?raw";
import serverError from "@/components/auth/ServerError.tsx?raw";
import setPasswordForm from "@/components/auth/SetPasswordForm.tsx?raw";
import signInForm from "@/components/auth/SignInForm.tsx?raw";
import submitButton from "@/components/auth/SubmitButton.tsx?raw";
import employeeForm from "@/components/employees/EmployeeForm.tsx?raw";
import inviteButton from "@/components/employees/InviteButton.tsx?raw";
import listClasses from "@/components/lists/classes.ts?raw";
import emptyState from "@/components/lists/EmptyState.astro?raw";
import listHeader from "@/components/lists/ListHeader.astro?raw";
import tableFrame from "@/components/lists/TableFrame.astro?raw";
import scheduleNotice from "@/components/schedules/ScheduleNotice.astro?raw";
import welcome from "@/components/Welcome.astro?raw";
import errorPage from "@/pages/500.astro?raw";
import absenceListPage from "@/pages/absences/index.astro?raw";
import setPasswordPage from "@/pages/auth/set-password.astro?raw";
import signInPage from "@/pages/auth/signin.astro?raw";
import employeeListPage from "@/pages/employees/index.astro?raw";
import startPage from "@/pages/index.astro?raw";
import scheduleListPage from "@/pages/schedules/index.astro?raw";
import shiftListPage from "@/pages/shifts/index.astro?raw";

// A colour or a size written into a view instead of read from the design tokens of `src/styles/global.css`: a hex value or
// a colour function, a class of the Tailwind palette, or an arbitrary value or property. A colour name written into
// `style="…"` is not caught.
const PALETTE =
  "slate|gray|zinc|neutral|stone|mauve|olive|mist|taupe|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black";
const COLOUR_PREFIXES =
  "bg|text|border(-[trblxyse])?|ring(-offset)?|outline|from|via|to|fill|stroke|shadow|divide|decoration|accent|caret|placeholder";

const LITERAL = new RegExp(
  [
    // A hex value or a colour function.
    String.raw`#[0-9a-fA-F]{3,8}\b`,
    String.raw`rgba?\(|hsla?\(|oklch\(|oklab\(|\b(lab|lch|hwb)\(`,
    // A class of the palette.
    String.raw`\b(${COLOUR_PREFIXES})-(${PALETTE})\b`,
    // A size in px or rem, also in an arbitrary breakpoint (`min-[320px]:`).
    String.raw`-\[[0-9.]+(px|rem)\]`,
    // Any other arbitrary value (`w-[50%]`), but not an arbitrary variant (`data-[state=open]:`).
    String.raw`-\[(?:[^[\]]|\[[^[\]]*\])*\](?!(/[\w-]+)?:)`,
    // An arbitrary property (`[color:red]`).
    String.raw`(?<![\w-])\[-{0,2}[a-z][a-z-]*:[^\]\s]+\]`,
  ].join("|"),
);

// The views that were moved to the tokens. A view that gets moved joins the list.
const TOKEN_VIEWS: [file: string, source: string][] = [
  ["components/AppHeader.astro", appHeader],
  ["components/Welcome.astro", welcome],
  ["pages/index.astro", startPage],
  ["components/auth/FormField.tsx", formField],
  ["components/auth/PasswordToggle.tsx", passwordToggle],
  ["components/auth/ServerError.tsx", serverError],
  ["components/auth/AuthCard.astro", authCard],
  ["components/auth/SignInForm.tsx", signInForm],
  ["components/auth/SubmitButton.tsx", submitButton],
  ["components/auth/SetPasswordForm.tsx", setPasswordForm],
  ["pages/auth/signin.astro", signInPage],
  ["pages/auth/set-password.astro", setPasswordPage],
  ["components/absences/AbsenceForm.tsx", absenceForm],
  ["components/absences/OwnAbsenceForm.tsx", ownAbsenceForm],
  ["components/employees/EmployeeForm.tsx", employeeForm],
  ["components/lists/classes.ts", listClasses],
  ["components/lists/EmptyState.astro", emptyState],
  ["components/lists/ListHeader.astro", listHeader],
  ["components/lists/TableFrame.astro", tableFrame],
  ["components/schedules/ScheduleNotice.astro", scheduleNotice],
  ["pages/schedules/index.astro", scheduleListPage],
  ["pages/shifts/index.astro", shiftListPage],
  ["components/employees/InviteButton.tsx", inviteButton],
  ["pages/employees/index.astro", employeeListPage],
  ["pages/absences/index.astro", absenceListPage],
  ["pages/500.astro", errorPage],
];

/** The lines that hold a literal, each with its number, so that a failure says where to look. */
function literalLines(source: string): string[] {
  return source.split("\n").flatMap((line, index) => (LITERAL.test(line) ? [`${index + 1}: ${line.trim()}`] : []));
}

describe("views on design tokens", () => {
  it.each(TOKEN_VIEWS)("%s has no literal colour or arbitrary value", (_file, source) => {
    // An import that brought nothing would pass for a clean file.
    expect(source.trim()).not.toBe("");
    expect(literalLines(source)).toStrictEqual([]);
  });
});

describe("the pattern of a literal", () => {
  it.each([
    "text-blue-100/70",
    "bg-white/5",
    "from-indigo-900",
    "w-[123px]",
    "#0a0e1a",
    "rgba(0, 0, 0, 0.5)",
    "oklch(1 0 0)",
    "oklab(0.5 0 0)",
    "border-t-white",
    "decoration-purple-300",
    "accent-purple-500",
    "placeholder-white/40",
    "ring-offset-white",
    "bg-mist-100",
    "w-[50%]",
    "h-[80vh]",
    "grid-cols-[1fr_2fr]",
    "bg-[red]/50",
    "min-[320px]:flex",
    "hover:[color:red]",
  ])("catches %s and names its line", (literal) => {
    expect(literalLines(`<div>\n  <p class="${literal}">`)).toStrictEqual([`2: <p class="${literal}">`]);
  });

  it.each([
    "text-muted-foreground",
    "bg-card",
    "border-border",
    "from-title-from",
    "hover:text-link-hover",
    "ring-ring",
    "bg-cosmic",
    "data-[state=open]:bg-card",
    "has-[>svg]:px-3",
    "has-[[data-slot=icon]]:px-3",
    "group-data-[open]/item:underline",
    "supports-[display:grid]:grid",
    "[&_svg]:size-4",
  ])("lets %s through", (allowed) => {
    expect(literalLines(`<p class="${allowed}">`)).toStrictEqual([]);
  });
});

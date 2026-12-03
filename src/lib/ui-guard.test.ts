import { describe, expect, it } from "vitest";
import appHeader from "@/components/AppHeader.astro?raw";
import welcome from "@/components/Welcome.astro?raw";
import startPage from "@/pages/index.astro?raw";

// A colour or a size written into a view instead of read from the design tokens of `src/styles/global.css`: a hex value or
// a colour function, an arbitrary value in px or rem, or a class of the Tailwind palette.
const LITERAL =
  /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|oklch\(|-\[[0-9.]+(px|rem)\]|\b(bg|text|border|ring|outline|from|via|to|fill|stroke|shadow|divide)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)\b/;

// The views that were moved to the tokens. A view that gets moved joins the list.
const TOKEN_VIEWS: [file: string, source: string][] = [
  ["components/AppHeader.astro", appHeader],
  ["components/Welcome.astro", welcome],
  ["pages/index.astro", startPage],
];

/** The lines that hold a literal, each with its number, so that a failure says where to look. */
function literalLines(source: string): string[] {
  return source.split("\n").flatMap((line, index) => (LITERAL.test(line) ? [`${index + 1}: ${line.trim()}`] : []));
}

describe("views on design tokens", () => {
  it.each(TOKEN_VIEWS)("%s has no literal colour or arbitrary value", (_file, source) => {
    // An import that brought nothing would pass for a clean file.
    expect(source).toContain("---");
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
  ])("lets the token class %s through", (token) => {
    expect(literalLines(`<p class="${token}">`)).toStrictEqual([]);
  });
});

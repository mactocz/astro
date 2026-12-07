// The classes the lists of the planner share. A row and a card stay written in their pages: the smoke test finds them by
// their own attributes and cells.

/** The action link of a row or a card, with the ring of the links of the header. */
export const rowLinkClass =
  "rounded-sm text-link transition-colors hover:text-link-hover hover:underline focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-ring";

/** One item of the list where the table is not shown. */
export const cardClass = "rounded-2xl border border-border bg-secondary p-4 backdrop-blur-xl";
/** The name that heads a card; a text someone typed adds `wrap-anywhere`. */
export const cardTitleClass = "font-semibold text-foreground";
/** A line of a card below its first one. */
export const cardLineClass = "mt-1 text-sm text-muted-foreground";
/** The action link of a card, below its lines. */
export const cardActionClass = `mt-3 inline-block py-1 text-sm ${rowLinkClass}`;

export const tableHeadClass = "border-b border-border text-muted-foreground";
export const headCellClass = "px-4 py-3 font-medium";
export const tableBodyClass = "divide-y divide-border";
export const cellClass = "px-4 py-3 text-muted-foreground";
/** The cell that names the row. */
export const keyCellClass = "px-4 py-3 font-semibold text-foreground";
/** The cell at the end of a row, with its action links; they stay on one line. */
export const actionCellClass = "px-4 py-3 text-right whitespace-nowrap";

/**
 * A text someone typed, in a table cell: it breaks inside the word rather than push the actions out of the frame, and
 * the minimum width keeps the column from being squeezed so far that ordinary words break.
 */
export const typedTextClass = "block min-w-32 wrap-anywhere";
/** An e-mail address in a table cell: the same, with room for an ordinary address on one line. */
export const typedAddressClass = "block min-w-52 wrap-anywhere";

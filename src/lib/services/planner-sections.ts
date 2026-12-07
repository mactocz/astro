// The sections of the planner's part of the app, which the header of the pages under the panel links to. Pure, so that
// the rule of the current section is tested without a page.

export const PLANNER_SECTIONS = [
  { href: "/employees", name: "Pracownicy" },
  { href: "/shifts", name: "Zmiany" },
  { href: "/schedules", name: "Grafiki" },
  { href: "/absences", name: "Nieobecności" },
] as const;

export interface CurrentSection {
  href: (typeof PLANNER_SECTIONS)[number]["href"];
  /** The value of `aria-current` of its link: "page" on the list of the section, "true" on one of its subpages. */
  current: "page" | "true";
}

/** The section a path belongs to (its list or a subpage of it), or null for any other path. */
export function plannerSectionOf(pathname: string): CurrentSection | null {
  const path = pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  for (const { href } of PLANNER_SECTIONS) {
    if (path === href) {
      return { href, current: "page" };
    }
    if (path.startsWith(`${href}/`)) {
      return { href, current: "true" };
    }
  }
  return null;
}
